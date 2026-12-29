import {
  type AuthenticatedUser,
  hashSessionToken,
  isAgentToken,
  resolveAgentToken,
  resolveSession,
  SESSION_COOKIE,
  sessionIsLive,
} from '@robis/auth';
import {
  agentTokens,
  type Database,
  type DocumentNotice,
  type EventMeta,
  findMembership,
  InstrumentRecorder,
  loadDocument,
  loadUpdate,
  publishDocumentUpdate,
  publishPresence,
  requiresTwoFactor,
  subscribeToDocumentUpdates,
  subscribeToEvents,
  subscribeToPresence,
  twoFactor,
  users,
} from '@robis/database';
import { Registry } from '@robis/metrics';
import {
  ADMISSION_REFUSALS,
  admissionRefusal,
  type ClientMessage,
  can,
  HUDDLE_CLIENT_TYPES,
  hears,
  INSTRUMENT_BOUNDS_MS,
  isUuid,
  type PresenceMessage,
  recipientOf,
  type ServerEvent,
  type ServerMessage,
  scopeKey,
  scopesSchema,
  TERMS_VERSION,
} from '@robis/shared';
import { contextFrom, endSpan, SpanKind, startSpan } from '@robis/telemetry';
import { log } from '@robis/telemetry/log';
import { and, eq, gt, isNotNull, isNull, or } from 'drizzle-orm';
import type postgres from 'postgres';
import * as Y from 'yjs';
import {
  directAudience,
  directParticipantIds,
  eventAudience,
  mayEnterHuddle,
} from './audiences.ts';
import { cleanAwareness } from './awareness.ts';
import { directTypingRelay } from './direct-typing.ts';
import { DocumentRooms, documentInWorkspace } from './documents.ts';
import { type HuddleIceConfig, huddleIceFrom, iceServersFor } from './huddle-ice.ts';
import { huddleRelay } from './huddle-relay.ts';
import { MAX_MESSAGE_BYTES, messageBudget } from './message-budget.ts';
import { PresenceRegistry } from './presence.ts';
import { typingRelay } from './typing.ts';

/**
 * WebSocket gateway.
 *
 * A separate process from the REST API rather than an upgrade handler bolted
 * onto Fastify. Two reasons: long-lived sockets and short request/response
 * traffic have opposite scaling shapes -- one is bounded by memory and file
 * descriptors, the other by CPU -- and separating them means a deploy of the
 * API does not drop every open connection.
 *
 * It shares the database and the session logic with the API, so there is one
 * definition of who you are and what you may see.
 */

/**
 * The client message kinds, as a set, so a `type` off the wire can be bounded
 * before it becomes a metric label. Anything else counts as `unknown` rather
 * than opening its own time series.
 */
const CLIENT_MESSAGE_TYPES: ReadonlySet<string> = new Set<ClientMessage['type']>([
  'subscribe',
  'scopes',
  'location',
  'ping',
  'typing',
  'typing.direct',
  'doc.open',
  'doc.close',
  'doc.update',
  'doc.awareness',
  ...HUDDLE_CLIENT_TYPES,
]);

/** How often each instance re-announces its presence entries to peers. Must be
 * comfortably below PRESENCE_TTL_MS so peers never expire a live connection. */
const REANNOUNCE_INTERVAL_MS = 15_000;
const SWEEP_INTERVAL_MS = 10_000;
/** How often one document's cursor roster goes out at most, while pointers move. */
const AWARENESS_EVERY_MS = 50;
/**
 * How often every joined feed is looked at again (C4): a member removed, or
 * a workspace that has come to require two-factor of someone without it,
 * stops hearing it within this long, open tab or not.
 */
const RECHECK_INTERVAL_MS = 30_000;
/**
 * How often an editor's right to an open document is read again while they
 * type (private boards): at most once in this long per connection and
 * document, so a burst of keystrokes costs one query.
 */
const DOC_RECHECK_EVERY_MS = 10_000;
/** What an editor hears when they type into submitted or approved minutes (O5). */
const MINUTES_READ_ONLY =
  'These minutes are read only: submitted minutes go back to draft with the chair, and approved minutes change only by a correcting motion at a meeting';
/** Closing a connection whose feed was cut off: a policy refusal (4000s are ours). */
const REFUSED_CLOSE_CODE = 4403;

/**
 * Why an account cannot join a workspace feed yet, or null if it can: the
 * same order the API asks in (the current terms, then a picture), read
 * fresh each time.
 */
async function notReadyBecause(
  db: Database,
  userId: string,
  workspaceId: string,
): Promise<string | null> {
  const [row] = await db
    .select({
      kind: users.avatarKind,
      ref: users.avatarRef,
      terms: users.termsVersion,
      account: users.kind,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const agent = row?.account === 'agent';
  const facts = {
    agent,
    agreedCurrentTerms: row?.terms === TERMS_VERSION,
    hasPicture: Boolean(row?.kind && row.ref),
    hasTwoFactor: false,
    workspaceRequiresTwoFactor: false,
  };
  // Two-factor is only looked up when it could be the answer: the terms and
  // a picture come first, and agents are never asked.
  const first = admissionRefusal(facts);
  if (first) return ADMISSION_REFUSALS[first];
  if (agent || !(await requiresTwoFactor(db, workspaceId))) return null;
  const [on] = await db
    .select({ userId: twoFactor.userId })
    .from(twoFactor)
    .where(and(eq(twoFactor.userId, userId), isNotNull(twoFactor.confirmedAt)))
    .limit(1);
  const refusal = admissionRefusal({
    ...facts,
    hasTwoFactor: Boolean(on),
    workspaceRequiresTwoFactor: true,
  });
  return refusal ? ADMISSION_REFUSALS[refusal] : null;
}

type SocketData = {
  connectionId: string;
  userId: string;
  name: string;
  /** Null until the client sends `subscribe` and passes the membership check. */
  workspaceId: string | null;
  location: string | null;
  /**
   * What this connection shows, as scope keys, or null for everything in its
   * workspace (stage 3, item 24). Cleared on each subscribe.
   */
  scopes: Set<string> | null;
  /** Documents this connection has open, so close can release all of them. */
  openDocuments: Set<string>;
  /** When each open document was last found readable by this connection, in ms. */
  documentCheckedAt: Map<string, number>;
  /** May read the workspace's channels, so may hear who is typing in them; not a guest. */
  readsChannels: boolean;
  /**
   * For an agent's socket: the token it came with and that token's
   * workspace. The socket joins only that workspace, and closes once the
   * token is revoked or expires, as the API stops honouring it.
   */
  agentToken: { id: string; workspaceId: string } | null;
  /**
   * For a person's socket: the hash of the session cookie it opened with,
   * so it closes once that session ends (signed out, expired, revoked, or
   * a sandbox past its time). Null for an agent's.
   */
  sessionHash: string | null;
};

export type GatewayOptions = {
  db: Database;
  /** Raw client: LISTEN holds a dedicated connection and must bypass the pool. */
  listenClient: postgres.Sql;
  port?: number;
  /** Origin allowed to open a socket. No default: see `loadConfig`. */
  webOrigin: string;
  instanceId?: string;
  /** The session cookie's name: `__Host-robis_session` in production. */
  sessionCookie?: string;
  /**
   * Where `/metrics` is served, apart from the public port, like the API's.
   * Left out, metrics are not served at all.
   */
  metrics?: { port: number; hostname: string };
  /** How often joined feeds are checked again; see RECHECK_INTERVAL_MS. */
  recheckIntervalMs?: number;
  /** Where huddles find their way between browsers; public STUN alone when left out. */
  huddleIce?: HuddleIceConfig;
};

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;

  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }

  return null;
}

export async function createGateway(options: GatewayOptions) {
  const { db, listenClient, port = 4001, webOrigin, sessionCookie = SESSION_COOKIE } = options;
  const instanceId = options.instanceId ?? crypto.randomUUID();

  const presence = new PresenceRegistry();
  /** Set once close() starts, so leaving sockets do not tell peers again. */
  let closing = false;
  // Each stored batch of edits is announced to the other gateways, by id
  // (stage 3, item 25); see `relayStoredUpdate`.
  const rooms = new DocumentRooms(db, {
    onStored: (documentId, seq) => publishDocumentUpdate(db, { documentId, seq, instanceId }),
    // Read-only minutes refused an edit already taken (O5): everyone in it hears so.
    onRefused: (documentId) => tellReadOnly(documentId),
  });
  const sockets = new Set<Bun.ServerWebSocket<SocketData>>();
  // Each connection's message budget (message-budget.ts).
  const budget = messageBudget();
  // Documents whose cursor roster changed and is waiting to go out.
  const awarenessDue = new Map<string, ReturnType<typeof setTimeout>>();
  // Who is typing in a channel: passed on to the workspace, never kept (typing.ts).
  const typing = typingRelay({
    instanceId,
    sockets: () => sockets,
    publish: (message) => publishPresence(db, message),
  });
  // Who is typing in a direct conversation: to its participants only (direct-typing.ts).
  const directTyping = directTypingRelay({
    instanceId,
    sockets: () => sockets,
    audience: (workspaceId, conversationId, userId) =>
      directAudience(db, workspaceId, conversationId, userId),
    publish: (message) => publishPresence(db, message),
  });
  // Voice huddles: who is in which, and the handshake between them (huddle-relay.ts).
  const huddleIce = options.huddleIce ?? huddleIceFrom({});
  const huddles = huddleRelay({
    instanceId,
    sockets: () => sockets,
    mayEnter: (who, place) => mayEnterHuddle(db, who, place),
    directPeople: (workspaceId, conversationId) =>
      directParticipantIds(db, workspaceId, conversationId),
    publish: (message) => publishPresence(db, message),
    iceServers: () => iceServersFor(huddleIce, Date.now()),
  });

  /*
   * Gateway metrics.
   *
   * The counters that matter here are the ones the API cannot see: fan-out
   * volume, and how many sockets are actually open. Connection count is a
   * collector rather than a tracked gauge because the set is already the
   * truth -- incrementing a parallel counter in `open` and `close` is one
   * missed path away from drifting from reality forever.
   *
   * No label carries a workspace id: the number of workspaces is unbounded,
   * and per-tenant traffic is not something a metrics endpoint should expose.
   */
  const registry = new Registry();
  registry.gauge('robis_ws_connections', 'Open WebSocket connections.').collect(() => sockets.size);
  registry
    .gauge('robis_ws_presence_entries', 'Presence entries held.')
    .collect(() => presence.size);
  registry.gauge('robis_ws_document_rooms', 'Document rooms in memory.').collect(() => rooms.size);
  registry
    .gauge('robis_ws_huddle_entries', 'Connections in a voice huddle.')
    .collect(() => huddles.size);

  const messagesIn = registry.counter(
    'robis_ws_messages_received_total',
    'Client messages handled, by type.',
    ['type'],
  );
  const eventsOut = registry.counter(
    'robis_ws_event_deliveries_total',
    'Individual event deliveries to sockets, by event type.',
    ['type'],
  );
  const upgrades = registry.counter(
    'robis_ws_upgrades_total',
    'WebSocket upgrade attempts, by outcome.',
    ['outcome'],
  );
  const fanOutSeconds = registry.histogram(
    'robis_ws_fanout_latency_seconds',
    'From an event being written to its reaching the open tabs that hear it, in seconds.',
    [],
    INSTRUMENT_BOUNDS_MS.map((ms) => ms / 1000),
  );

  /*
   * The same timing, counted per minute into the database (Phase 6), so the
   * Insights page can show it without a Prometheus. Measured across two
   * clocks, the writer's and this gateway's, so it is as good as their
   * agreement; a reading below zero counts as zero.
   */
  const fanOut = new InstrumentRecorder(db, 'fanout_latency', instanceId, {
    warn: (fields, message) => log.warn(`gateway: ${message}`, fields as Record<string, unknown>),
  });
  fanOut.start();

  /** Tail of the in-flight handler chain for each connection. */
  const pendingWork = new WeakMap<Bun.ServerWebSocket<SocketData>, Promise<void>>();

  function send(socket: Bun.ServerWebSocket<SocketData>, message: ServerMessage) {
    socket.send(JSON.stringify(message));
  }

  /** Push the current presence roster for a workspace to everyone in it. */
  function broadcastPresence(workspaceId: string) {
    const users = presence.forWorkspace(workspaceId);
    const message = JSON.stringify({
      type: 'presence',
      workspaceId,
      users,
    } satisfies ServerMessage);

    for (const socket of sockets) {
      if (socket.data.workspaceId === workspaceId) socket.send(message);
    }
  }

  /** A personal event to its one recipient only; any other by what the client shows. */
  function deliversTo(data: SocketData, event: ServerEvent): boolean {
    const recipient = recipientOf(event);
    return recipient === null ? hears(data.scopes, event) : data.userId === recipient;
  }

  /**
   * Events reach sockets in the order they were published, though finding
   * who may hear one waits on the database: each waits for the one before.
   */
  let fanOutQueue: Promise<void> = Promise.resolve();
  function queueEvent(event: ServerEvent, meta: EventMeta) {
    fanOutQueue = fanOutQueue.then(() => fanOutEvent(event, meta));
  }

  /**
   * Who may hear it, then out it goes. An event about a private board goes
   * to its people only (`eventAudience`); when that cannot be read, to
   * nobody, as a client re-reads everything when it reconnects anyway.
   */
  async function fanOutEvent(event: ServerEvent, meta: EventMeta) {
    // Who may read a board changed, or the board is gone with its documents:
    // every open document in its workspace is read again, and those its
    // editor may no longer read are closed.
    if (event.type === 'board.access_changed' || event.type === 'project.deleted') {
      recheckDocumentsIn(event.workspaceId);
    }
    // Minutes submitted, withdrawn, approved or corrected (O5): an open copy reads its lock again
    // before the next edit is taken.
    if (event.type === 'minutes.changed') await readLockOf(event.documentId);
    let audience: Set<string> | null;
    try {
      audience = await eventAudience(db, event);
    } catch (error) {
      log.warn('gateway: event audience not read, event held back', {
        type: event.type,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    broadcastEvent(event, meta, audience);
    // A private board's readers changed: its people heard which board, and
    // everyone else, the people just taken off it among them, hears only
    // that their boards may have changed, so their lists drop it now.
    if (event.type === 'board.access_changed' && audience !== null) {
      broadcastEvent(
        { type: 'boards.changed', workspaceId: event.workspaceId, actorId: null },
        meta,
        null,
      );
    }
  }

  function broadcastEvent(event: ServerEvent, meta: EventMeta, audience: Set<string> | null) {
    const { traceparent, publishedAt } = meta;
    // A span per fan-out, continuing the write that caused it (A5): the
    // browsers get the event alone, never the trace.
    const { span } = startSpan(`fanout ${event.type}`, {
      kind: SpanKind.CONSUMER,
      parent: contextFrom(traceparent),
      attributes: { 'robis.event.type': event.type, 'robis.instance_id': instanceId },
    });
    const message = JSON.stringify({ type: 'event', event } satisfies ServerMessage);

    let delivered = 0;
    for (const socket of sockets) {
      // Membership was verified at subscribe time, and revocation closes the
      // socket, so workspace id is sufficient for access; scopes then narrow
      // it to what the client shows.
      if (
        socket.data.workspaceId === event.workspaceId &&
        (audience === null || audience.has(socket.data.userId)) &&
        deliversTo(socket.data, event)
      ) {
        socket.send(message);
        delivered++;
      }
    }

    // Counts deliveries, not events: one write reaching fifty sockets is the
    // quantity that describes fan-out cost, and dividing by the event count
    // gives the average audience.
    if (delivered > 0) eventsOut.inc({ type: event.type }, delivered);
    // Timed only when it reached someone: an event nobody hears has no latency.
    if (delivered > 0 && publishedAt !== null) {
      const latencyMs = Math.max(0, Date.now() - publishedAt);
      fanOutSeconds.observe({}, latencyMs / 1000);
      fanOut.record(latencyMs);
    }
    span.setAttribute('robis.deliveries', delivered);
    endSpan(span);
  }

  /** The plain-HTTP side of the gateway: liveness and scraping, no upgrade. */
  function serveOperationalEndpoint(pathname: string): Response | null {
    if (pathname === '/health') {
      return Response.json({
        status: 'ok',
        instanceId,
        connections: sockets.size,
        presence: presence.size,
        documentRooms: rooms.size,
        huddleEntries: huddles.size,
      });
    }

    return null;
  }

  /**
   * Everything that has to hold before a socket is opened.
   *
   * Returns the user on success and a `Response` to send back otherwise, so
   * each refusal is counted at the point it is decided rather than inferred
   * later from a status code.
   */
  async function authenticateUpgrade(request: Request): Promise<
    | {
        user: AuthenticatedUser;
        agentToken: SocketData['agentToken'];
        sessionHash: SocketData['sessionHash'];
      }
    | Response
  > {
    // Browsers do not enforce same-origin on WebSockets, so the gateway has
    // to check Origin itself; otherwise any site could open an authenticated
    // socket using the visitor's cookie.
    const origin = request.headers.get('origin');
    if (origin && origin !== webOrigin) {
      upgrades.inc({ outcome: 'forbidden_origin' });
      return new Response('Forbidden origin', { status: 403 });
    }

    // An agent's token, for a client that is not a browser: no Origin, and
    // an Authorization header, which a browser can neither omit nor set on
    // a socket. The socket then passes the same membership checks as anyone
    // when it subscribes, so an agent hears only its own workspace.
    const bearer = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if (!origin && bearer && isAgentToken(bearer)) {
      const resolved = await resolveAgentToken(db, bearer, '');
      if (!resolved) {
        upgrades.inc({ outcome: 'invalid_agent_token' });
        return new Response('Unauthorized', { status: 401 });
      }
      return {
        user: resolved.user,
        agentToken: { id: resolved.token.id, workspaceId: resolved.token.workspaceId },
        sessionHash: null,
      };
    }

    const token = readCookie(request.headers.get('cookie'), sessionCookie);
    if (!token) {
      upgrades.inc({ outcome: 'no_session' });
      return new Response('Unauthorized', { status: 401 });
    }

    const user = await resolveSession(db, token);
    if (!user) {
      // Distinguished from `no_session` on purpose: a cookie that no longer
      // resolves is an expiry or a revocation, which is a different story
      // from a client that never had one.
      upgrades.inc({ outcome: 'invalid_session' });
      return new Response('Unauthorized', { status: 401 });
    }

    return { user, agentToken: null, sessionHash: hashSessionToken(token) };
  }

  const server = Bun.serve<SocketData>({
    port,

    async fetch(request, srv) {
      const url = new URL(request.url);

      const operational = serveOperationalEndpoint(url.pathname);
      if (operational) return operational;

      if (url.pathname !== '/ws') return new Response('Not found', { status: 404 });

      const authenticated = await authenticateUpgrade(request);
      if (authenticated instanceof Response) return authenticated;
      const { user, agentToken, sessionHash } = authenticated;

      const upgraded = srv.upgrade(request, {
        data: {
          connectionId: crypto.randomUUID(),
          userId: user.id,
          name: user.name,
          workspaceId: null,
          location: null,
          scopes: null,
          openDocuments: new Set<string>(),
          documentCheckedAt: new Map<string, number>(),
          readsChannels: false,
          agentToken,
          sessionHash,
        } satisfies SocketData,
      });

      upgrades.inc({ outcome: upgraded ? 'accepted' : 'failed' });
      return upgraded ? undefined : new Response('Upgrade failed', { status: 400 });
    },

    websocket: {
      // A bigger message closes the socket rather than being read.
      maxPayloadLength: MAX_MESSAGE_BYTES,

      open(socket) {
        sockets.add(socket);
      },

      message(socket, raw) {
        // Over its budget, a connection's messages are dropped until it slows.
        if (!budget.take(socket.data.connectionId)) {
          messagesIn.inc({ type: 'over_budget' });
          return;
        }
        let message: ClientMessage;
        try {
          message = JSON.parse(String(raw)) as ClientMessage;
        } catch {
          messagesIn.inc({ type: 'malformed' });
          return send(socket, { type: 'error', message: 'Malformed message' });
        }

        // `type` comes off the wire, so it is bounded to the known kinds
        // before becoming a label. An attacker sending `{"type":"<random>"}`
        // in a loop would otherwise grow the registry without limit.
        messagesIn.inc({ type: CLIENT_MESSAGE_TYPES.has(message.type) ? message.type : 'unknown' });

        /*
         * Handle one message at a time per connection.
         *
         * Several handlers are async, and the runtime does not wait for one to
         * finish before delivering the next. A client that sends `subscribe`
         * immediately followed by `doc.open` would otherwise race: the second
         * runs while the first is still awaiting its membership lookup, sees no
         * workspace on the socket, and is rejected. Chaining keeps the observable
         * order the same as the wire order.
         */
        enqueue(socket, () => dispatch(socket, message));
      },

      async close(socket) {
        sockets.delete(socket);
        typing.forget(socket.data.connectionId);
        directTyping.forget(socket.data.connectionId);
        huddles.forget(socket.data.connectionId);
        budget.forget(socket.data.connectionId);

        // Let queued handlers finish before releasing rooms, so an update still
        // being applied is not dropped on the floor.
        await pendingWork.get(socket)?.catch(() => {});

        await leaveFeed(socket);
      },
    },
  });

  /** Run work for one connection after what it already has queued. */
  function enqueue(socket: Bun.ServerWebSocket<SocketData>, work: () => unknown) {
    const next = (pendingWork.get(socket) ?? Promise.resolve())
      .then(async () => {
        await work();
      })
      .catch((error) => {
        log.error('gateway: message handler failed', { err: error });
      });
    pendingWork.set(socket, next);
    return next;
  }

  /** Give up a connection's documents and its place in a workspace's roster. */
  async function leaveFeed(socket: Bun.ServerWebSocket<SocketData>) {
    const { workspaceId, connectionId, openDocuments } = socket.data;
    // Off the feed and out of its documents first, so nothing more is heard
    // or written while the rooms are let go.
    socket.data.workspaceId = null;
    socket.data.location = null;
    socket.data.scopes = null;
    const documents = [...openDocuments];
    openDocuments.clear();
    socket.data.documentCheckedAt.clear();
    // Out of any huddle too: the others stop calling a connection that went.
    // Telling peers can fail (the database may be going while a socket
    // closes); that is logged, never thrown from a closing socket.
    await huddles.leave(connectionId).catch((error: unknown) => {
      log.warn('gateway: huddle leaving not told to peers', { err: error });
    });

    // Leaving the last seat in a room flushes its pending writes, so a
    // closed tab does not strand unsaved edits.
    for (const documentId of documents) {
      const room = await rooms.leave(documentId, connectionId);
      if (room) broadcastAwareness(documentId);
    }

    if (!workspaceId) return;

    presence.remove(connectionId);
    broadcastPresence(workspaceId);
    // While shutting down, the bye already told peers to drop every entry of
    // ours, and the database may be gone: saying it again per socket would
    // only fail. Otherwise a failed telling is logged, not thrown from a
    // closing socket; peers drop the entry when its time runs out anyway.
    if (closing) return;
    await publishPresence(db, { kind: 'remove', instanceId, connectionId, workspaceId }).catch(
      (error: unknown) => {
        log.warn('gateway: presence removal not told to peers', { err: error });
      },
    );
  }

  /** Why someone may not watch a workspace now, or null when they may. */
  /** Whether an agent's token is still unrevoked and unexpired. */
  async function tokenStillGood(tokenId: string): Promise<boolean> {
    const [row] = await db
      .select({ id: agentTokens.id })
      .from(agentTokens)
      .where(
        and(
          eq(agentTokens.id, tokenId),
          isNull(agentTokens.revokedAt),
          or(isNull(agentTokens.expiresAt), gt(agentTokens.expiresAt, new Date())),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async function refusalOf(userId: string, workspaceId: string) {
    if (!(await findMembership(db, workspaceId, userId))) {
      return 'You are no longer a member of that workspace';
    }
    return notReadyBecause(db, userId, workspaceId);
  }

  /**
   * Look at every joined feed again (C4). The check at subscribe alone would
   * let an open tab keep hearing a workspace after its member was removed,
   * or after it came to require two-factor of someone without it. Each
   * connection is looked at in its own turn, so a verdict is never older
   * than the subscribe before it. A connection cut off is told why and
   * closed, so the page shows it is no longer live.
   */
  async function recheckFeeds() {
    const ended = await endedSessions();
    await Promise.all(
      [...sockets].map((socket) => enqueue(socket, () => recheckOne(socket, ended))),
    );
  }

  /**
   * The sessions, among those with a socket open, that no longer let their
   * holder in: one query each, however many tabs share it.
   */
  async function endedSessions(): Promise<Set<string>> {
    const hashes = new Set<string>();
    for (const socket of sockets) if (socket.data.sessionHash) hashes.add(socket.data.sessionHash);
    const checked = await Promise.all(
      [...hashes].map(async (hash) => [hash, await sessionIsLive(db, hash)] as const),
    );
    return new Set(checked.filter(([, live]) => !live).map(([hash]) => hash));
  }

  /** Tell a connection why, and close it. */
  async function cutOff(socket: Bun.ServerWebSocket<SocketData>, reason: string) {
    if (socket.data.workspaceId) await leaveFeed(socket);
    send(socket, { type: 'error', message: reason });
    socket.close(REFUSED_CLOSE_CODE, 'Refused');
  }

  async function recheckOne(socket: Bun.ServerWebSocket<SocketData>, ended: Set<string>) {
    const { userId, workspaceId, agentToken, sessionHash } = socket.data;
    // An agent's token revoked or expired: the socket goes, joined or not.
    if (agentToken && !(await tokenStillGood(agentToken.id))) {
      return cutOff(socket, 'This token is no longer valid');
    }
    // Likewise a person's session: signed out, expired, or a sandbox ended.
    if (sessionHash && ended.has(sessionHash)) {
      return cutOff(socket, 'You have been signed out');
    }
    if (!workspaceId) return;
    const reason = await refusalOf(userId, workspaceId);
    if (reason && socket.data.workspaceId === workspaceId) return cutOff(socket, reason);
    // Still a member: still in the room or conversation of any huddle they are in?
    await huddles.recheck(socket);
    // And may they still read each document they have open (private boards)?
    await recheckDocuments(socket);
  }

  /** Read again whether an open document is read-only minutes; a failure leaves the trigger to refuse. */
  async function readLockOf(documentId: string) {
    const room = rooms.get(documentId);
    if (!room) return;
    try {
      await room.readLock();
    } catch (error) {
      log.warn('gateway: minutes lock not read', {
        documentId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Close a document on a connection that may no longer read it, and say so. */
  async function shutDocument(socket: Bun.ServerWebSocket<SocketData>, documentId: string) {
    socket.data.documentCheckedAt.delete(documentId);
    if (!socket.data.openDocuments.delete(documentId)) return;
    const room = await rooms.leave(documentId, socket.data.connectionId);
    if (room) broadcastAwareness(documentId);
    send(socket, { type: 'error', message: 'Document not found' });
  }

  /** Whether this connection may still edit the document; closed for it when not. */
  async function stillReads(socket: Bun.ServerWebSocket<SocketData>, documentId: string) {
    const { workspaceId, userId } = socket.data;
    const reads =
      workspaceId !== null && (await documentInWorkspace(db, documentId, workspaceId, userId));
    if (!reads) {
      await shutDocument(socket, documentId);
      return false;
    }
    socket.data.documentCheckedAt.set(documentId, Date.now());
    return true;
  }

  /** Read again every document a connection has open. */
  async function recheckDocuments(socket: Bun.ServerWebSocket<SocketData>) {
    for (const documentId of [...socket.data.openDocuments]) await stillReads(socket, documentId);
  }

  /** Read again the open documents of every connection in a workspace, each in its own turn. */
  function recheckDocumentsIn(workspaceId: string) {
    for (const socket of sockets) {
      if (socket.data.workspaceId !== workspaceId || socket.data.openDocuments.size === 0) continue;
      void enqueue(socket, () => recheckDocuments(socket));
    }
  }

  /** One handler per message type, so the switch stays flat as kinds are added. */
  function dispatch(socket: Bun.ServerWebSocket<SocketData>, message: ClientMessage) {
    switch (message.type) {
      case 'subscribe':
        return handleSubscribe(socket, message.workspaceId);
      case 'scopes':
        return handleScopes(socket, message.scopes);
      case 'location':
        return handleLocation(socket, message.location);
      case 'ping':
        return handlePing(socket);
      case 'typing':
        return typing.heardFrom(socket, message.channelId);
      case 'typing.direct':
        return directTyping.heardFrom(socket, message.conversationId);
      case 'doc.open':
        return handleDocOpen(socket, message.documentId);
      case 'doc.close':
        return handleDocClose(socket, message.documentId);
      case 'doc.update':
        return handleDocUpdate(socket, message.documentId, message.update);
      case 'doc.awareness':
        return handleDocAwareness(socket, message.documentId, message.state);
      case 'huddle.join':
      case 'huddle.leave':
      case 'huddle.look':
      case 'huddle.update':
      case 'huddle.signal':
        // Checked there: these come off the wire unread.
        return huddles.handle(socket, message);
    }
  }

  /**
   * Join a workspace feed.
   *
   * Authorization happens here rather than at connect time: the cookie proves
   * who you are, membership proves what you may watch.
   */
  async function handleSubscribe(socket: Bun.ServerWebSocket<SocketData>, workspaceId: string) {
    // An agent's token is for one workspace, as at the API.
    const pinned = socket.data.agentToken?.workspaceId;
    if (pinned && pinned !== workspaceId.toLowerCase()) {
      return send(socket, { type: 'error', message: 'Not a member of that workspace' });
    }
    const membership = await findMembership(db, workspaceId, socket.data.userId);

    if (!membership) {
      return send(socket, { type: 'error', message: 'Not a member of that workspace' });
    }

    // The same rules as the API's: a member who has not agreed to the
    // current terms, or has no picture, cannot join a workspace feed yet,
    // and documents open only through a joined feed. Read now rather than
    // at connect, so an answer given in another tab counts without
    // reconnecting.
    const reason = await notReadyBecause(db, socket.data.userId, workspaceId);
    if (reason) return send(socket, { type: 'error', message: reason });

    const previous = socket.data.workspaceId;
    // A huddle belongs to the workspace it is in: moving to another leaves it.
    if (previous && previous !== workspaceId) await huddles.leave(socket.data.connectionId);
    socket.data.workspaceId = workspaceId;
    socket.data.readsChannels = can(membership.role, 'channel:read');
    socket.data.location = null;
    // A new workspace starts with everything; the client narrows it again.
    socket.data.scopes = null;

    await announce(socket);
    send(socket, { type: 'ready', userId: socket.data.userId, workspaceId });

    broadcastPresence(workspaceId);
    // Leaving one workspace for another changes both rosters.
    if (previous && previous !== workspaceId) broadcastPresence(previous);
  }

  /**
   * Narrow the events this connection hears to what it shows. Scopes are
   * filters within the workspace already joined, never access: an id from
   * another workspace simply matches nothing.
   */
  function handleScopes(socket: Bun.ServerWebSocket<SocketData>, scopes: unknown) {
    if (!socket.data.workspaceId) {
      return send(socket, { type: 'error', message: 'Subscribe to a workspace first' });
    }
    const parsed = scopesSchema.safeParse(scopes);
    if (!parsed.success) return send(socket, { type: 'error', message: 'Not a list of scopes' });
    socket.data.scopes = new Set(parsed.data.map(scopeKey));
  }

  async function handleLocation(socket: Bun.ServerWebSocket<SocketData>, location: string | null) {
    const { workspaceId } = socket.data;
    if (!workspaceId) return;

    socket.data.location = location;
    await announce(socket);
    broadcastPresence(workspaceId);
  }

  /** Refreshes this connection's TTL locally and on peers. */
  async function handlePing(socket: Bun.ServerWebSocket<SocketData>) {
    if (socket.data.workspaceId) await announce(socket);
  }

  /**
   * Send a document's cursor roster once the current burst of moves is in:
   * however many pointers move at once, everyone gets at most one roster
   * per AWARENESS_EVERY_MS, always with the latest places.
   */
  function broadcastAwarenessSoon(documentId: string) {
    if (awarenessDue.has(documentId)) return;
    awarenessDue.set(
      documentId,
      setTimeout(() => {
        awarenessDue.delete(documentId);
        broadcastAwareness(documentId);
      }, AWARENESS_EVERY_MS),
    );
  }

  /** Push the current cursor roster for a document to everyone editing it. */
  function broadcastAwareness(documentId: string) {
    const room = rooms.get(documentId);
    if (!room) return;

    const message = JSON.stringify({
      type: 'doc.awareness',
      documentId,
      users: room.awarenessList(),
    } satisfies ServerMessage);

    for (const socket of sockets) {
      if (socket.data.openDocuments.has(documentId)) socket.send(message);
    }
  }

  /** Say to everyone with the document open that it is minutes, read only (O5). */
  function tellReadOnly(documentId: string, only?: Bun.ServerWebSocket<SocketData>) {
    const message = JSON.stringify({
      type: 'error',
      message: MINUTES_READ_ONLY,
    } satisfies ServerMessage);
    for (const socket of only ? [only] : sockets) {
      if (socket.data.openDocuments.has(documentId)) socket.send(message);
    }
  }

  /** Robis a document update to every other editor. The sender already has it. */
  function broadcastDocUpdate(documentId: string, update: string, from: string) {
    const message = JSON.stringify({
      type: 'doc.update',
      documentId,
      update,
      actorId: from,
    } satisfies ServerMessage);

    for (const socket of sockets) {
      if (socket.data.connectionId === from) continue;
      if (socket.data.openDocuments.has(documentId)) socket.send(message);
    }
  }

  /**
   * Join a document room.
   *
   * The document must live in the workspace this socket is subscribed to --
   * membership was checked at subscribe time, and this ties the document to
   * that same tenant so a document id from elsewhere is not reachable.
   */
  async function handleDocOpen(socket: Bun.ServerWebSocket<SocketData>, documentId: string) {
    const { workspaceId } = socket.data;
    if (!workspaceId) {
      return send(socket, { type: 'error', message: 'Subscribe to a workspace first' });
    }

    if (
      !isUuid(documentId) ||
      !(await documentInWorkspace(db, documentId, workspaceId, socket.data.userId))
    ) {
      return send(socket, { type: 'error', message: 'Document not found' });
    }

    const room = await rooms.join(documentId, {
      connectionId: socket.data.connectionId,
      userId: socket.data.userId,
      name: socket.data.name,
      awareness: cleanAwareness(null),
    });

    socket.data.openDocuments.add(documentId);
    socket.data.documentCheckedAt.set(documentId, Date.now());

    // One catch-up message rather than a replay of the update log.
    send(socket, {
      type: 'doc.sync',
      documentId,
      update: Buffer.from(room.fullState()).toString('base64'),
    });

    broadcastAwareness(documentId);
  }

  async function handleDocClose(socket: Bun.ServerWebSocket<SocketData>, documentId: string) {
    socket.data.documentCheckedAt.delete(documentId);
    if (!socket.data.openDocuments.delete(documentId)) return;

    const room = await rooms.leave(documentId, socket.data.connectionId);
    if (room) broadcastAwareness(documentId);
  }

  /**
   * Whether this socket still has the document open and may still read
   * it, read again now and then while they type: a board made private, or
   * someone taken off it, stops their edits within moments.
   */
  async function stillEditing(socket: Bun.ServerWebSocket<SocketData>, documentId: string) {
    if (!socket.data.openDocuments.has(documentId)) return false;
    const checkedAt = socket.data.documentCheckedAt.get(documentId) ?? 0;
    return Date.now() - checkedAt < DOC_RECHECK_EVERY_MS || stillReads(socket, documentId);
  }

  /** A document update as sent, base64; null when it does not decode. */
  function decodedUpdate(encoded: string): Uint8Array | null {
    try {
      return new Uint8Array(Buffer.from(encoded, 'base64'));
    } catch {
      return null;
    }
  }

  async function handleDocUpdate(
    socket: Bun.ServerWebSocket<SocketData>,
    documentId: string,
    encoded: string,
  ) {
    if (!(await stillEditing(socket, documentId))) return;
    const room = rooms.get(documentId);
    if (!room) return;

    const update = decodedUpdate(encoded);
    if (!update) return send(socket, { type: 'error', message: 'Malformed document update' });

    // Submitted or approved minutes (O5): read only. Nothing goes into the copy or to anyone.
    if (room.locked) return tellReadOnly(documentId, socket);

    // Nothing new means nothing to robis -- Yjs tolerates duplicates, but the
    // other editors should not pay for them.
    // Who typed it, for the contribution record; an agent's socket is null,
    // as the agent records what it does itself.
    const authorId = socket.data.agentToken ? null : socket.data.userId;
    if (room.applyUpdate(update, authorId)) {
      broadcastDocUpdate(documentId, encoded, socket.data.connectionId);
    }
  }

  function handleDocAwareness(
    socket: Bun.ServerWebSocket<SocketData>,
    documentId: string,
    state: unknown,
  ) {
    const room = rooms.get(documentId);
    const participant = room?.participants.get(socket.data.connectionId);
    if (!participant) return;

    // Cursor positions are ephemeral by definition; they are never persisted.
    participant.awareness = cleanAwareness(state);
    broadcastAwarenessSoon(documentId);
  }

  /** Record a connection locally and tell peers about it. */
  async function announce(socket: Bun.ServerWebSocket<SocketData>) {
    const { connectionId, userId, name, workspaceId, location } = socket.data;
    if (!workspaceId) return;

    presence.upsert({
      connectionId,
      instanceId,
      workspaceId,
      userId,
      name,
      location,
      lastSeenAt: Date.now(),
    });

    await publishPresence(db, {
      kind: 'upsert',
      instanceId,
      connectionId,
      workspaceId,
      userId,
      name,
      location,
    });
  }

  const unsubscribeEvents = await subscribeToEvents(listenClient, queueEvent);

  /**
   * Another gateway stored an edit: if this one has the document open, read
   * the update and pass it to this gateway's editors. Gone already (folded
   * into the snapshot), the whole document is read instead, which Yjs
   * applies just as safely.
   */
  async function relayStoredUpdate(notice: DocumentNotice) {
    if (notice.instanceId === instanceId) return;
    const room = rooms.get(notice.documentId);
    if (!room) return;
    const update =
      (await loadUpdate(db, notice.documentId, notice.seq)) ??
      Y.encodeStateAsUpdate(await loadDocument(db, notice.documentId));
    if (room.applyStored(update)) {
      broadcastDocUpdate(
        notice.documentId,
        Buffer.from(update).toString('base64'),
        `peer:${notice.instanceId}`,
      );
    }
  }
  const unsubscribeDocuments = await subscribeToDocumentUpdates(listenClient, (notice) => {
    void relayStoredUpdate(notice).catch((error) => {
      log.error(`document ${notice.documentId}: relay failed`, { err: error });
    });
  });

  /** Apply a peer's presence delta and rebroadcast any roster it changed. */
  function applyPresenceGossip(message: PresenceMessage) {
    // Our own gossip is already applied locally.
    if (message.instanceId === instanceId) return;
    // Typing rides the same channel, but is not presence: it is passed on, not kept.
    if (message.kind === 'typing') return typing.fromPeer(message);
    if (message.kind === 'typing.direct') return directTyping.fromPeer(message);
    if (
      message.kind === 'huddle.upsert' ||
      message.kind === 'huddle.remove' ||
      message.kind === 'huddle.signal'
    ) {
      return void huddles.fromPeer(message).catch((error) => {
        log.error('gateway: huddle gossip failed', { err: error });
      });
    }
    if (message.kind === 'bye') {
      void huddles.instanceGone(message.instanceId).catch((error) => {
        log.error('gateway: huddle goodbye failed', { err: error });
      });
    }

    for (const workspaceId of presence.apply(message)) broadcastPresence(workspaceId);
  }

  const unsubscribePresence = await subscribeToPresence(listenClient, applyPresenceGossip);

  const reannounce = setInterval(() => {
    for (const socket of sockets) void announce(socket);
    void huddles.reannounce().catch((error) => {
      log.error('gateway: huddle reannounce failed', { err: error });
    });
  }, REANNOUNCE_INTERVAL_MS);

  const sweeper = setInterval(() => {
    for (const workspaceId of presence.sweep()) broadcastPresence(workspaceId);
    void huddles
      .sweep()
      .catch((error) => log.error('gateway: huddle sweep failed', { err: error }));
  }, SWEEP_INTERVAL_MS);

  // One pass at a time: a slow database skips a tick rather than piling up.
  let rechecking = false;
  const recheck = setInterval(() => {
    if (rechecking) return;
    rechecking = true;
    void recheckFeeds()
      .catch((error) => log.error('gateway: recheck failed', { err: error }))
      .finally(() => {
        rechecking = false;
      });
  }, options.recheckIntervalMs ?? RECHECK_INTERVAL_MS);

  // Not on the public port, where sockets and /health are.
  const metricsServer = options.metrics
    ? Bun.serve({
        ...options.metrics,
        fetch: (request) =>
          new URL(request.url).pathname === '/metrics'
            ? new Response(registry.render(), {
                headers: { 'content-type': Registry.CONTENT_TYPE },
              })
            : new Response('Not found', { status: 404 }),
      })
    : null;

  return {
    server,
    port: server.port,
    metricsPort: metricsServer?.port ?? null,
    instanceId,
    presence,
    recheckFeeds,
    /** The fan-out timings, for a test to write out without waiting a minute. */
    fanOut,

    async close() {
      closing = true;
      clearInterval(reannounce);
      clearInterval(sweeper);
      clearInterval(recheck);
      for (const timer of awarenessDue.values()) clearTimeout(timer);
      awarenessDue.clear();

      // Tell peers to drop our entries immediately rather than waiting for TTL.
      await publishPresence(db, { kind: 'bye', instanceId }).catch(() => {});
      await unsubscribeEvents().catch(() => {});
      await unsubscribeDocuments().catch(() => {});
      await unsubscribePresence().catch(() => {});

      for (const socket of sockets) socket.close(1001, 'Server shutting down');
      sockets.clear();

      // Persist anything still debounced before the process goes away.
      await rooms.closeAll();
      await fanOut.stop();

      await server.stop(true);
      metricsServer?.stop(true);
    },
  };
}
