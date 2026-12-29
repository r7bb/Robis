import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, lt, or, type SQL, sql } from 'drizzle-orm';
import { AUDIT_KEY_ID, type AuditKeyring, auditKeyring } from './audit-keys.ts';
import { commitPersonal, type PersonalFields, personalHolds } from './audit-redaction.ts';
import { queueAutomation, triggerOf } from './automation.ts';
import { auditEntryVisibleTo } from './board-access.ts';
import { queueChatPosts } from './chat-feeds.ts';
import type { Executor, Tx } from './index.ts';
import { type ACTOR_KINDS, auditEvents, auditStreamCursors, workspaces } from './schema.ts';
import { countAuditedUsage } from './usage-counting.ts';
import { queueWebhooks } from './webhooks.ts';

/**
 * The audit trail: write, read, verify.
 *
 * Every event belongs to one workspace's chain. Within a workspace, `seq`
 * runs 1, 2, 3 with no gaps, and `hash` is SHA-256 over the event's fields
 * plus the previous event's hash. Change a stored field and that row's hash
 * no longer matches; remove a row and the sequence has a hole; rewrite a row
 * and its hash and the next row's link breaks. `verifyAuditChain` names the
 * first place any of those happens.
 *
 * New events are signed: the hash is an HMAC with a key held outside the
 * database (`audit-keys.ts`), so rewriting rows consistently needs the key as
 * well as write access. Events from before signing was added stay as they
 * were, an unkeyed SHA-256, and verify as such, but only before the first
 * signed event in their chain. Every chain from before signing is given one,
 * once, by `bun run audit:seal` when upgrading (`audit-seal.ts`); after that,
 * a chain with no signed event, or with an unsigned event after a signed
 * one, was rewritten without the key.
 *
 * What it still cannot catch on its own: dropping the newest rows, which
 * leaves a consistent chain. The defence is a copy held elsewhere -- the
 * SIEM stream, or a head hash someone wrote down -- which is why
 * verification reports the head.
 */

export type ActorKind = (typeof ACTOR_KINDS)[number];

export type AuditActor = {
  /** Null only for events Robis causes itself. */
  id: string | null;
  kind: ActorKind;
  requestId?: string | null;
  /** For a rule (B9): how many rules deep the change that set it off was. */
  depth?: number;
};

export type AuditInput = {
  workspaceId: string;
  entityType: string;
  entityId: string;
  eventType: string;
  payload?: Record<string, unknown>;
  /**
   * Personal fields about someone, kept outside the hashed payload so they
   * can be erased later without breaking the chain (`audit-redaction.ts`).
   */
  personal?: PersonalFields;
};

/** Everything the hash covers, in the shape it is stored. */
export type ChainedFields = {
  workspaceId: string;
  seq: number;
  actorId: string | null;
  actorKind: ActorKind;
  requestId: string | null;
  entityType: string;
  entityId: string;
  eventType: string;
  payload: string;
  createdAt: Date;
  prevHash: string | null;
  /** The key that signed it; null for an event from before signing. */
  keyId: string | null;
  /** A commitment to personal fields kept outside the hash, if any. */
  personalCommitment?: string | null;
};

/** Bumped if the hashed fields ever change, so old and new rows stay checkable. */
const HASH_VERSION = 'v1';
/** Signed: an HMAC over the same fields plus the id of the key. */
const KEYED_VERSION = 'v2';
/** Signed, and also covering a commitment to personal fields kept beside it. */
const COMMITTED_VERSION = 'v3';

/** The event names a key this server does not hold. */
export class UnknownAuditKeyError extends Error {
  constructor(readonly keyId: string) {
    super(`audit key "${keyId}" is not configured`);
  }
}

/** ASCII unit separator: cannot occur in a uuid, a code-defined name, or JSON text. */
const SEPARATOR = '\x1f';

/**
 * Advisory-lock namespace for chain appends, so these locks cannot collide
 * with any other advisory lock taken in this database.
 */
const AUDIT_LOCK_NAMESPACE = 4242;

/**
 * How long a writer waits for the workspace's append lock before giving up.
 *
 * A waiter holds a pooled connection while it waits, so without a bound a
 * burst of writes to one busy workspace could drain the pool and stall
 * every other workspace with it. Failing one request is the better outcome.
 */
const AUDIT_LOCK_TIMEOUT = '5s';

/**
 * The chain hash: an HMAC for a signed event, SHA-256 for an older one.
 *
 * The unkeyed form is mirrored in SQL by `robis_audit_hash` (migration
 * 0010), which backfilled the first chains; `tests/audit.test.ts` holds the
 * two to the same answer.
 */
export function auditHash(fields: ChainedFields, keyring?: AuditKeyring): string {
  // Null, and only null, means unsigned. An empty string is a key id that
  // names nothing, and must never pass as the unsigned form.
  const signed = fields.keyId !== null;
  const commitment = fields.personalCommitment ?? null;
  const version = commitment === null ? KEYED_VERSION : COMMITTED_VERSION;
  const parts = [
    ...(signed ? [version, fields.keyId as string] : [HASH_VERSION]),
    fields.prevHash ?? '',
    fields.workspaceId,
    String(fields.seq),
    fields.actorId ?? '',
    fields.actorKind,
    fields.requestId ?? '',
    fields.entityType,
    fields.entityId,
    fields.eventType,
    fields.payload,
    fields.createdAt.toISOString(),
    ...(commitment === null ? [] : [commitment]),
  ];

  // Unreachable through `recordAudit`, but a field containing the separator
  // would make two different events hash alike, so refuse rather than hope.
  if (parts.some((part) => part.includes(SEPARATOR))) {
    throw new Error('audit field contains the field separator');
  }

  const text = parts.join(SEPARATOR);
  if (fields.keyId === null) return createHash('sha256').update(text, 'utf8').digest('hex');

  // Read only for a signed event, so a process with no keys can still check
  // the unsigned events from before signing.
  const secret = (keyring ?? auditKeyring()).keys.get(fields.keyId);
  if (!secret) throw new UnknownAuditKeyError(fields.keyId);
  return createHmac('sha256', secret).update(text, 'utf8').digest('hex');
}

/**
 * Take a workspace chain's append lock until the transaction ends.
 *
 * `hashtext` folds the workspace id to 32 bits. Two workspaces that collide
 * share a lock and queue behind each other; correctness is unaffected,
 * because every read under it is filtered by workspace.
 */
export async function lockAuditChain(tx: Tx, workspaceId: string) {
  // `set local` ends with the transaction, and the audit write is the last
  // statement in it, so nothing else inherits the shorter timeout.
  await tx.execute(sql.raw(`set local lock_timeout = '${AUDIT_LOCK_TIMEOUT}'`));
  await tx.execute(
    sql`select pg_advisory_xact_lock(${AUDIT_LOCK_NAMESPACE}, hashtext(${workspaceId}))`,
  );
}

/**
 * Append one event to its workspace's chain.
 *
 * Takes a transaction, not a database, and the type enforces it: the event
 * must commit or roll back with the change it describes, and the lock below
 * is only held until the end of a transaction.
 *
 * The advisory lock serialises appends per workspace, so two concurrent
 * writers cannot both read seq 41 and both write 42. It is held until commit,
 * which is also what keeps `seq` in commit order: event 43 cannot be numbered
 * until 42 is visible. Call this last in the transaction, so the lock is held
 * for as little of it as possible. Relies on READ COMMITTED (the default):
 * the select after the lock must see the previous holder's committed row.
 */
export async function recordAudit(tx: Tx, actor: AuditActor, input: AuditInput) {
  // Uuids are hashed in the form Postgres returns them, so a client that sent
  // one in upper case cannot produce a row that later fails verification.
  const workspaceId = input.workspaceId.toLowerCase();
  await lockAuditChain(tx, workspaceId);

  const [last] = await tx
    .select({ seq: auditEvents.seq, hash: auditEvents.hash })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId))
    .orderBy(desc(auditEvents.seq))
    .limit(1);

  const fields: ChainedFields = {
    workspaceId,
    seq: (last?.seq ?? 0) + 1,
    actorId: actor.id?.toLowerCase() ?? null,
    actorKind: actor.kind,
    requestId: actor.requestId ?? null,
    entityType: input.entityType,
    entityId: input.entityId.toLowerCase(),
    eventType: input.eventType,
    payload: JSON.stringify(input.payload ?? {}),
    // Set here rather than by the column default, and at millisecond
    // precision, so the value hashed is exactly the value stored.
    createdAt: new Date(),
    prevHash: last?.hash ?? null,
    keyId: auditKeyring().currentId,
  };

  // Personal fields are stored beside the event and only committed to.
  const personal = input.personal ? commitPersonal(input.personal) : null;
  const hashed: ChainedFields = {
    ...fields,
    personalCommitment: personal?.personalCommitment ?? null,
  };

  const [row] = await tx
    .insert(auditEvents)
    .values({ ...hashed, ...(personal ?? {}), hash: auditHash(hashed) })
    .returning();

  // Rules listening for this kind of change are asked, after commit (B9).
  const trigger = triggerOf(input.eventType, input.payload);
  if (trigger) {
    await queueAutomation(tx, {
      eventId: row!.id,
      workspaceId,
      trigger,
      depth: actor.kind === 'rule' ? (actor.depth ?? 0) + 1 : 0,
    });
  }
  // And webhooks listening for it are sent it, after commit (C7).
  await queueWebhooks(tx, row!);
  // And Slack or Discord channels following the board are posted it, after commit.
  await queueChatPosts(tx, row!);
  // And, where an owner turned on usage counts (X5), counted toward its
  // feature: the workspace, the day and the feature, nothing else.
  await countAuditedUsage(tx, workspaceId, input.eventType, fields.createdAt);
  return row!;
}

export type AuditRow = typeof auditEvents.$inferSelect;

export type ChainBreak = {
  seq: number;
  /** Null when the row is missing altogether. */
  eventId: string | null;
  reason:
    | 'missing'
    | 'altered'
    | 'relinked'
    | 'truncated'
    | 'downgraded'
    | 'unverifiable'
    | 'unsigned';
  detail: string;
};

export type ChainReport = {
  ok: boolean;
  /** Events walked in this check: all of them, or those after `fromSeq`. */
  checked: number;
  /** Where the walk began: 0 for the whole chain, or a checkpoint's seq. */
  fromSeq: number;
  /** The newest event seen, for comparison with a copy held elsewhere. */
  head: { seq: number; hash: string } | null;
  broken: ChainBreak | null;
};

/** Rows per round trip while walking the chain, to bound memory. */
const VERIFY_BATCH = 500;

/**
 * Whether a row's stored hash is the hash of its contents.
 *
 * A row edited to contain the field separator cannot be hashed at all; that
 * is a changed row too, and must be reported as one rather than surfacing as
 * a 500 that reads as "could not check".
 */
/** Whether one stored event still hashes to the hash stored with it. */
export function eventHashHolds(row: AuditRow): boolean {
  return hashMatches(row) === 'ok';
}

function hashMatches(row: AuditRow): 'ok' | 'altered' | 'unknown-key' {
  // A key id the configuration could never have issued is an edit, not a
  // missing key: reporting it as "unverifiable" would hand a forger a softer
  // verdict for the price of a made-up id.
  if (row.keyId !== null && !AUDIT_KEY_ID.test(row.keyId)) return 'altered';
  // Personal fields still present must be the ones committed to.
  if (!personalHolds(row)) return 'altered';
  try {
    const expected = Buffer.from(auditHash(row), 'utf8');
    const stored = Buffer.from(row.hash, 'utf8');
    return expected.length === stored.length && timingSafeEqual(expected, stored)
      ? 'ok'
      : 'altered';
  } catch (error) {
    return error instanceof UnknownAuditKeyError ? 'unknown-key' : 'altered';
  }
}

/** Check one row against the one before it. Null means it holds. */
function checkLink(
  row: AuditRow,
  expectedSeq: number,
  prevHash: string | null,
  signedBefore: boolean,
): ChainBreak | null {
  if (row.seq !== expectedSeq) {
    return {
      seq: expectedSeq,
      eventId: null,
      reason: 'missing',
      detail: `Event ${expectedSeq} is missing: the chain jumps from ${expectedSeq - 1} to ${row.seq}.`,
    };
  }

  // Unsigned events only ever precede signed ones. One after a signed event
  // was written by someone who could not sign it.
  if (row.keyId === null && signedBefore) {
    return {
      seq: row.seq,
      eventId: row.id,
      reason: 'downgraded',
      detail: `Event ${row.seq} is unsigned but follows signed events: it was rewritten without the key.`,
    };
  }

  const hash = hashMatches(row);
  if (hash === 'unknown-key') {
    return {
      seq: row.seq,
      eventId: row.id,
      reason: 'unverifiable',
      detail: `Event ${row.seq} names key "${row.keyId}", which this server does not hold, so it cannot be checked. Either that key was retired while events still needed it, or the event was changed.`,
    };
  }
  if (hash === 'altered') {
    return {
      seq: row.seq,
      eventId: row.id,
      reason: 'altered',
      detail: `Event ${row.seq} was changed after it was written: its contents no longer match its hash.`,
    };
  }

  if (row.prevHash !== prevHash) {
    return {
      seq: row.seq,
      eventId: row.id,
      reason: 'relinked',
      detail: `Event ${row.seq} does not follow event ${row.seq - 1}: one of them was replaced.`,
    };
  }

  return null;
}

/**
 * The stream's delivered position, if the workspace has been streamed.
 *
 * The one outside copy the database itself knows about: if the chain now
 * ends before a seq the receiver already acknowledged, the newest events
 * were removed, which a chain on its own cannot notice.
 */
async function deliveredSeq(db: Executor, workspaceId: string): Promise<number> {
  const [cursor] = await db
    .select({ seq: auditStreamCursors.deliveredSeq })
    .from(auditStreamCursors)
    .where(eq(auditStreamCursors.workspaceId, workspaceId));

  return cursor?.seq ?? 0;
}

function truncated(head: ChainReport['head'], delivered: number): ChainBreak {
  const last = head?.seq ?? 0;
  return {
    seq: last + 1,
    eventId: null,
    reason: 'truncated',
    detail: `The trail ends at event ${last}, but the SIEM stream already received up to ${delivered}: newer events were removed.`,
  };
}

/** A point already verified, to walk on from instead of from the start. */
export type ChainStart = { seq: number; hash: string; signed: boolean };

/**
 * Walk a workspace's chain and report the first break.
 *
 * From the first event, or from `start`: a point an earlier check already
 * verified. The caller is responsible for that point being trustworthy (see
 * `audit-checkpoints.ts`, which signs it); the walk only checks that the
 * events after it follow on.
 */
export async function verifyAuditChain(
  db: Executor,
  workspaceId: string,
  start?: ChainStart,
): Promise<ChainReport> {
  const fromSeq = start?.seq ?? 0;
  let expectedSeq = fromSeq + 1;
  let prevHash: string | null = start?.hash ?? null;
  let head: ChainReport['head'] = start ? { seq: start.seq, hash: start.hash } : null;
  let checked = 0;
  let signed = start?.signed ?? false;

  for (;;) {
    const rows = await db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspaceId), gt(auditEvents.seq, expectedSeq - 1)))
      .orderBy(asc(auditEvents.seq))
      .limit(VERIFY_BATCH);

    for (const row of rows) {
      const broken = checkLink(row, expectedSeq, prevHash, signed);
      if (broken) return { ok: false, checked, fromSeq, head, broken };

      checked++;
      signed ||= row.keyId !== null;
      expectedSeq = row.seq + 1;
      prevHash = row.hash;
      head = { seq: row.seq, hash: row.hash };
    }

    if (rows.length < VERIFY_BATCH) break;
  }

  const broken = await endOfChainBreak(db, workspaceId, head, signed);
  return { ok: broken === null, checked, fromSeq, head, broken };
}

/** A stretch of the chain, as a contribution record names it (C4). */
export type ChainRange = {
  fromSeq: number;
  toSeq: number;
  /** The hash `toSeq` had when the range was taken. */
  toHash: string;
};

/**
 * Walk one stretch of a workspace's chain and report its first break:
 * every event from `fromSeq` to `toSeq` present, unchanged and linked to the
 * one before (the event before the range is taken as it stands), and the
 * last still carrying the hash it had when the range was named. The same
 * checks as `verifyAuditChain`, over a range a record was built from.
 */
export async function verifyAuditRange(
  db: Executor,
  workspaceId: string,
  range: ChainRange,
): Promise<ChainReport> {
  const { fromSeq, toSeq } = range;
  const [before] =
    fromSeq > 1
      ? await db
          .select({ hash: auditEvents.hash, keyId: auditEvents.keyId })
          .from(auditEvents)
          .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.seq, fromSeq - 1)))
      : [];
  let expectedSeq = fromSeq;
  let prevHash: string | null = before?.hash ?? null;
  // Unsigned events only ever come before signed ones, so the one before
  // the range says whether any before it was signed.
  let signed = before ? before.keyId !== null : false;
  let head: ChainReport['head'] = null;
  let checked = 0;

  while (expectedSeq <= toSeq) {
    const rows = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspaceId),
          gt(auditEvents.seq, expectedSeq - 1),
          lt(auditEvents.seq, toSeq + 1),
        ),
      )
      .orderBy(asc(auditEvents.seq))
      .limit(VERIFY_BATCH);
    if (rows.length === 0) break;

    for (const row of rows) {
      const broken = checkLink(row, expectedSeq, prevHash, signed);
      if (broken) return { ok: false, checked, fromSeq, head, broken };
      checked++;
      signed ||= row.keyId !== null;
      expectedSeq = row.seq + 1;
      prevHash = row.hash;
      head = { seq: row.seq, hash: row.hash };
    }
  }

  const broken = rangeEndBreak(range, head, expectedSeq);
  return { ok: broken === null, checked, fromSeq, head, broken };
}

/** What only the end of a range can say: it all came, and ends where it did. */
function rangeEndBreak(
  range: ChainRange,
  head: ChainReport['head'],
  expectedSeq: number,
): ChainBreak | null {
  if (expectedSeq <= range.toSeq) {
    return {
      seq: expectedSeq,
      eventId: null,
      reason: 'missing',
      detail: `Event ${expectedSeq} is missing: the range ends before ${range.toSeq}.`,
    };
  }
  if (head && head.hash !== range.toHash) {
    return {
      seq: range.toSeq,
      eventId: null,
      reason: 'relinked',
      detail: `Event ${range.toSeq} is not the event the record was built from: its hash has changed since.`,
    };
  }
  return null;
}

/** What can only be judged once the walk reaches the end of the chain. */
async function endOfChainBreak(
  db: Executor,
  workspaceId: string,
  head: ChainReport['head'],
  signed: boolean,
): Promise<ChainBreak | null> {
  // Every chain holds a signed event once it has been sealed. One with
  // events and no signature was rewritten end to end without the key.
  if (head && !signed) {
    return {
      seq: head.seq,
      eventId: null,
      reason: 'unsigned',
      detail:
        'No event in this trail is signed, though every trail carries a signed event: it was rewritten without the key.',
    };
  }

  const delivered = await deliveredSeq(db, workspaceId);
  return delivered > (head?.seq ?? 0) ? truncated(head, delivered) : null;
}

export type AuditQuery = {
  /** Events with a greater seq, oldest first. Use 0 to read from the start. */
  after?: number;
  /** Events with a smaller seq, newest first. The default with neither. */
  before?: number;
  limit: number;
  actorId?: string;
  entityType?: string;
};

/**
 * A page of one workspace's trail, keyset-paged by `seq`.
 *
 * `after` reads forwards, which is what an exporter wants: remember the last
 * seq and ask for what came next. Without it the page is newest first, which
 * is what a person reading the trail wants.
 */
/**
 * Who may read who was let onto a board: changes to who may read a private
 * board stay on the trail for every admin, on it or not (board-access.ts).
 */
export const BOARD_ACCESS_EVENTS = [
  'project.made_private',
  'project.made_public',
  'project.person_added',
  'project.person_removed',
  'project.admin_joined',
] as const;

/**
 * `readerId`, for a person reading the trail in the app: entries about a
 * private board they are not on are left out, but for who was let onto it.
 * The stream to a SIEM passes none and reads every entry, as an admin set
 * it up to. A page read this way has gaps in `seq` where entries were left
 * out, so its links do not join up across them; the stream's copy does.
 */
export async function listAuditEvents(
  db: Executor,
  workspaceId: string,
  query: AuditQuery,
  readerId?: string,
) {
  const forwards = query.after !== undefined;
  const filters: SQL[] = [eq(auditEvents.workspaceId, workspaceId)];
  if (readerId) {
    filters.push(
      or(
        inArray(auditEvents.eventType, [...BOARD_ACCESS_EVENTS]),
        auditEntryVisibleTo(readerId, workspaceId),
      )!,
    );
  }

  if (query.after !== undefined) filters.push(gt(auditEvents.seq, query.after));
  if (query.before !== undefined) filters.push(lt(auditEvents.seq, query.before));
  if (query.actorId) filters.push(eq(auditEvents.actorId, query.actorId));
  if (query.entityType) filters.push(eq(auditEvents.entityType, query.entityType));

  const rows = await db
    .select()
    .from(auditEvents)
    .where(and(...filters))
    .orderBy(forwards ? asc(auditEvents.seq) : desc(auditEvents.seq))
    .limit(query.limit);

  const last = rows.at(-1);
  return { rows, nextCursor: rows.length === query.limit && last ? last.seq : null };
}

/**
 * The stored payload as JSON, or the raw text if it no longer parses.
 *
 * Only a row edited behind the application's back can fail to parse. It must
 * still export -- an exporter that stops at the tampered row hides exactly
 * the row someone needs to see -- and the chain check reports it.
 */
function parsePayload(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * The wire shape for export and streaming. Stable: receivers depend on it;
 * `keyId` was added without changing any other field.
 *
 * `payload` is parsed for convenience; `JSON.stringify` reproduces the stored
 * text for everything Robis writes. An unsigned event (`keyId` null) can be
 * re-hashed by anyone. A signed one is an HMAC, so only a holder of that key
 * can recompute it: a receiver checks the links (`prevHash`) on its own, and
 * the signatures only if it is given the key.
 */
export function toExported(row: AuditRow) {
  return {
    /** Idempotency key: the same event always carries the same key. */
    key: row.id,
    workspaceId: row.workspaceId,
    seq: row.seq,
    occurredAt: row.createdAt.toISOString(),
    actor: { id: row.actorId, kind: row.actorKind },
    requestId: row.requestId,
    entity: { type: row.entityType, id: row.entityId },
    type: row.eventType,
    payload: parsePayload(row.payload),
    prevHash: row.prevHash,
    hash: row.hash,
    /** Which key signed it: null for an unsigned event from before signing. */
    keyId: row.keyId,
    /**
     * The commitment to personal fields kept beside the event, so a receiver
     * can check the hash. The fields themselves are not sent: a copy in a
     * SIEM is one an erasure could not reach.
     */
    personalCommitment: row.personalCommitment,
  };
}

export type ExportedAuditEvent = ReturnType<typeof toExported>;

/**
 * Workspaces with events the stream has not delivered yet, in a fixed order.
 *
 * The newest seq per workspace is a single backward probe of the
 * `(workspace_id, seq)` key, so a fully delivered workspace costs one index
 * lookup per poll rather than a walk over everything it ever recorded.
 */
export async function workspacesBehindStream(db: Executor) {
  const rows = await db.execute<{ id: string; delivered_seq: string | number }>(sql`
    select w.id, coalesce(c.delivered_seq, 0) as delivered_seq
    from ${workspaces} w
    left join ${auditStreamCursors} c on c.workspace_id = w.id
    where (
      select a.seq from ${auditEvents} a
      where a.workspace_id = w.id
      order by a.seq desc
      limit 1
    ) > coalesce(c.delivered_seq, 0)
    order by w.id
  `);

  return rows.map((row) => ({ workspaceId: row.id, deliveredSeq: Number(row.delivered_seq) }));
}

/**
 * Events recorded but not yet acknowledged by the audit stream's receiver,
 * across every workspace (A5): its lag, for the worker's metrics. The
 * latest sequence per workspace comes from the (workspace, seq) index.
 */
export async function auditStreamLag(db: Executor): Promise<number> {
  const [row] = await db.execute<{ lag: string | number | null }>(sql`
    select coalesce(sum(greatest(latest.seq - coalesce(c.delivered_seq, 0), 0)), 0) as lag
    from ${workspaces} w
    left join ${auditStreamCursors} c on c.workspace_id = w.id
    cross join lateral (
      select a.seq from ${auditEvents} a where a.workspace_id = w.id order by a.seq desc limit 1
    ) latest
  `);
  return Number(row?.lag ?? 0);
}

/**
 * Record that a receiver acknowledged everything up to `seq`.
 *
 * `greatest` keeps the cursor from moving backwards when two workers ship
 * the same workspace at once: the slower one may finish second with an
 * older position, and must not undo the faster one's progress.
 */
export async function advanceStreamCursor(db: Executor, workspaceId: string, seq: number) {
  await db
    .insert(auditStreamCursors)
    .values({ workspaceId, deliveredSeq: seq })
    .onConflictDoUpdate({
      target: auditStreamCursors.workspaceId,
      set: {
        deliveredSeq: sql`greatest(${auditStreamCursors.deliveredSeq}, excluded.delivered_seq)`,
        updatedAt: new Date(),
      },
    });
}
