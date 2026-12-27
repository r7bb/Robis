import { deflateRawSync, inflateRawSync } from 'node:zlib';
import {
  type HuddleEnd,
  type HuddleIceServer,
  type HuddlePlace,
  type HuddleRefusal,
  type HuddleSignal,
  type PresenceMessage,
  parseHuddleMessage,
  parseHuddleSignal,
  type ServerMessage,
} from '@robis/shared';
import { type HuddleEntry, HuddleRegistry, type HuddleSpot, personOf } from './huddles.ts';
import { messageBudget } from './message-budget.ts';

/**
 * Voice huddles over the gateway: who is in which, and the handshake
 * between their browsers. The sound itself never comes here; it goes from
 * browser to browser. Every message is checked for shape and size, held to
 * a budget, and passed on only between two connections in the same huddle,
 * which in turn is in a room or conversation each of them may be in. Kept in
 * memory only (huddles.ts); nothing is written down.
 */

export type HuddleSocket = {
  data: {
    connectionId: string;
    userId: string;
    name: string;
    workspaceId: string | null;
    /** May read the workspace's rooms; without it, no room's huddle is seen. */
    readsChannels: boolean;
  };
  send(message: string): unknown;
};

type Gossip = Extract<
  PresenceMessage,
  { kind: 'huddle.upsert' | 'huddle.remove' | 'huddle.signal' }
>;

/** Joining, leaving and changing mute or sharing: a short burst, then one every two seconds. */
const CONTROL_BURST = 10;
const CONTROL_PER_SECOND = 0.5;
/** Asking who is in a room's huddle, as rooms are opened one after another. */
const LOOK_BURST = 30;
const LOOK_PER_SECOND = 2;
/** Handshake messages: a join to five others sends a hundred or so candidates at once. */
const SIGNAL_BURST = 300;
const SIGNAL_PER_SECOND = 50;

/** A handshake message longer than this goes between gateways deflated (NOTIFY keeps to 8000 bytes). */
const PLAIN_SIGNAL_MAX_BYTES = 6_000;
/** The most a deflated message may grow back to: a little over the longest one allowed. */
const INFLATED_MAX_BYTES = 32_000;

/** A handshake message as it goes to another gateway. */
export function packSignal(signal: HuddleSignal): { signal: string; packed: boolean } {
  const json = JSON.stringify(signal);
  if (Buffer.byteLength(json, 'utf8') <= PLAIN_SIGNAL_MAX_BYTES) {
    return { signal: json, packed: false };
  }
  return { signal: deflateRawSync(json).toString('base64'), packed: true };
}

/** A handshake message from another gateway, checked again; null if it is not one. */
export function unpackSignal(text: string, packed: boolean): HuddleSignal | null {
  try {
    const json = packed
      ? inflateRawSync(Buffer.from(text, 'base64'), {
          maxOutputLength: INFLATED_MAX_BYTES,
        }).toString('utf8')
      : text;
    return parseHuddleSignal(JSON.parse(json));
  } catch {
    return null;
  }
}

export function huddleRelay(options: {
  instanceId: string;
  sockets: () => Iterable<HuddleSocket>;
  /**
   * Whether this person may be in, or see, the huddle at a place now: for a
   * room, one of the workspace's that they may read; for a direct
   * conversation, one they are still in.
   */
  mayEnter: (
    who: { userId: string; workspaceId: string; readsChannels: boolean },
    place: HuddlePlace,
  ) => Promise<boolean>;
  /** A direct conversation's current participants, who alone hear of its huddle. */
  directPeople: (workspaceId: string, conversationId: string) => Promise<readonly string[]>;
  /** Tells the other gateway instances. */
  publish: (message: Gossip) => Promise<void>;
  /** The STUN (and any TURN) servers handed to a browser as it joins. */
  iceServers: () => HuddleIceServer[];
  now?: () => number;
}) {
  const { instanceId } = options;
  const now = options.now ?? Date.now;
  const registry = new HuddleRegistry();
  const control = messageBudget({ burst: CONTROL_BURST, perSecond: CONTROL_PER_SECOND, now });
  const looks = messageBudget({ burst: LOOK_BURST, perSecond: LOOK_PER_SECOND, now });
  const signals = messageBudget({ burst: SIGNAL_BURST, perSecond: SIGNAL_PER_SECOND, now });

  function send(socket: HuddleSocket, message: ServerMessage) {
    socket.send(JSON.stringify(message));
  }

  function localSocket(connectionId: string): HuddleSocket | null {
    for (const socket of options.sockets()) {
      if (socket.data.connectionId === connectionId) return socket;
    }
    return null;
  }

  function refuse(socket: HuddleSocket, workspaceId: string, reason: HuddleRefusal) {
    send(socket, { type: 'huddle.refused', workspaceId, reason });
  }

  function upsertGossip(entry: HuddleEntry): Gossip {
    const { lastSeenAt: _seen, ...fields } = entry;
    return { kind: 'huddle.upsert', ...fields };
  }

  /** Who may hear of the huddle at a spot, among this instance's sockets. */
  async function listenersOf(spot: HuddleSpot): Promise<(socket: HuddleSocket) => boolean> {
    const { workspaceId, place } = spot;
    if (place.kind === 'room') {
      return (socket) => socket.data.workspaceId === workspaceId && socket.data.readsChannels;
    }
    const people = new Set(await options.directPeople(workspaceId, place.id));
    return (socket) => socket.data.workspaceId === workspaceId && people.has(socket.data.userId);
  }

  /** Tell everyone here who may see it who is in the huddle at a spot now. */
  async function broadcast(spot: HuddleSpot) {
    const hears = await listenersOf(spot);
    const people = registry.peopleIn(spot.workspaceId, spot.place).map(personOf);
    const text = JSON.stringify({
      type: 'huddle.state',
      workspaceId: spot.workspaceId,
      place: spot.place,
      people,
    } satisfies ServerMessage);
    for (const socket of options.sockets()) if (hears(socket)) socket.send(text);
  }

  async function broadcastAll(spots: readonly HuddleSpot[]) {
    for (const spot of spots) await broadcast(spot);
  }

  function tellEnded(entry: HuddleEntry, reason: HuddleEnd) {
    const socket = localSocket(entry.connectionId);
    if (!socket) return;
    send(socket, {
      type: 'huddle.ended',
      workspaceId: entry.workspaceId,
      place: entry.place,
      reason,
    });
  }

  /** Out of its huddle, for whatever reason: the others are told, here and elsewhere. */
  async function takeOut(connectionId: string, reason: HuddleEnd | null) {
    const entry = registry.leave(connectionId);
    if (!entry) return;
    if (reason) tellEnded(entry, reason);
    await broadcast(entry);
    await options.publish({ kind: 'huddle.remove', instanceId, connectionId });
  }

  async function join(socket: HuddleSocket, workspaceId: string, place: HuddlePlace) {
    const { connectionId, userId, name, readsChannels } = socket.data;
    if (!(await options.mayEnter({ userId, workspaceId, readsChannels }, place))) {
      return refuse(socket, workspaceId, 'not_allowed');
    }
    // The feed may have changed while that was asked.
    if (socket.data.workspaceId !== workspaceId) return;
    const at = now();
    const outcome = registry.join({
      connectionId,
      instanceId,
      workspaceId,
      place,
      userId,
      name,
      muted: false,
      sharing: false,
      joinedAt: at,
      lastSeenAt: at,
    });
    if (!outcome.ok) return refuse(socket, workspaceId, outcome.reason);
    const entry = registry.get(connectionId)!;
    // A replaced connection on another instance is told by its own gateway,
    // which hears of this join from the upsert below.
    if (outcome.replaced?.instanceId === instanceId) tellEnded(outcome.replaced, 'elsewhere');
    send(socket, {
      type: 'huddle.joined',
      workspaceId,
      place,
      you: connectionId,
      people: registry.peopleIn(workspaceId, place).map(personOf),
      iceServers: options.iceServers(),
    });
    await broadcastAll([...(outcome.left ? [outcome.left] : []), entry]);
    await options.publish(upsertGossip(entry));
  }

  async function update(
    socket: HuddleSocket,
    workspaceId: string,
    change: { muted?: boolean; sharing?: boolean },
  ) {
    const outcome = registry.update(socket.data.connectionId, change);
    if (!outcome.ok) return refuse(socket, workspaceId, outcome.reason);
    await broadcast(outcome.entry);
    await options.publish(upsertGossip(outcome.entry));
  }

  async function look(socket: HuddleSocket, workspaceId: string, place: HuddlePlace) {
    const { userId, readsChannels } = socket.data;
    if (!(await options.mayEnter({ userId, workspaceId, readsChannels }, place))) return;
    if (socket.data.workspaceId !== workspaceId) return;
    send(socket, {
      type: 'huddle.state',
      workspaceId,
      place,
      people: registry.peopleIn(workspaceId, place).map(personOf),
    });
  }

  /** A handshake message to one connection here, if it is still in the sender's huddle. */
  function deliver(from: string, to: string, signal: HuddleSignal) {
    const target = registry.relayTarget(from, to);
    if (!target || target.instanceId !== instanceId) return false;
    const socket = localSocket(to);
    if (!socket || socket.data.workspaceId !== target.workspaceId) return false;
    send(socket, { type: 'huddle.signal', workspaceId: target.workspaceId, from, signal });
    return true;
  }

  async function signal(socket: HuddleSocket, to: string, message: HuddleSignal) {
    const from = socket.data.connectionId;
    const target = registry.relayTarget(from, to);
    if (!target) return;
    if (target.instanceId === instanceId) {
      deliver(from, to, message);
      return;
    }
    await options.publish({
      kind: 'huddle.signal',
      instanceId,
      workspaceId: target.workspaceId,
      from,
      to,
      ...packSignal(message),
    });
  }

  /** Spends from the budget this kind of message draws on; false when it is spent. */
  function spend(socket: HuddleSocket, type: string): boolean {
    const id = socket.data.connectionId;
    if (type === 'huddle.signal') return signals.take(id);
    if (type === 'huddle.look') return looks.take(id);
    return control.take(id);
  }

  return {
    /** A huddle message from a client, as it came off the wire. */
    async handle(socket: HuddleSocket, raw: unknown): Promise<void> {
      const { workspaceId } = socket.data;
      if (!workspaceId) {
        return send(socket, { type: 'error', message: 'Subscribe to a workspace first' });
      }
      const message = parseHuddleMessage(raw);
      if (!message) return send(socket, { type: 'error', message: 'Malformed huddle message' });
      if (!spend(socket, message.type)) {
        if (message.type === 'huddle.join' || message.type === 'huddle.update') {
          refuse(socket, workspaceId, 'too_fast');
        }
        return;
      }
      switch (message.type) {
        case 'huddle.join':
          return join(socket, workspaceId, message.place);
        case 'huddle.leave':
          return takeOut(socket.data.connectionId, null);
        case 'huddle.look':
          return look(socket, workspaceId, message.place);
        case 'huddle.update':
          return update(socket, workspaceId, { muted: message.muted, sharing: message.sharing });
        case 'huddle.signal':
          return signal(socket, message.to, message.signal);
      }
    },

    /** Another instance's news: someone in a huddle there, gone, or a message for here. */
    async fromPeer(message: Gossip): Promise<void> {
      if (message.instanceId === instanceId) return;
      if (message.kind === 'huddle.signal') {
        const decoded = unpackSignal(message.signal, message.packed);
        if (decoded) deliver(message.from, message.to, decoded);
        return;
      }
      const { changed, displaced } = registry.apply(message, instanceId, now());
      for (const entry of displaced) {
        tellEnded(entry, 'elsewhere');
        await options.publish({
          kind: 'huddle.remove',
          instanceId,
          connectionId: entry.connectionId,
        });
      }
      await broadcastAll(changed);
    },

    /** Another instance said goodbye: everyone it had in a huddle is out. */
    async instanceGone(otherInstanceId: string): Promise<void> {
      await broadcastAll(registry.removeInstance(otherInstanceId));
    },

    /** A connection left its workspace feed or closed: out of any huddle it was in. */
    async leave(connectionId: string): Promise<void> {
      await takeOut(connectionId, null);
    },

    /** A closed connection: its budgets go too. */
    forget(connectionId: string): void {
      control.forget(connectionId);
      looks.forget(connectionId);
      signals.forget(connectionId);
    },

    /**
     * Looked at again with the rest of the feed: someone who may no longer be
     * in their huddle's room or conversation is taken out of it.
     */
    async recheck(socket: HuddleSocket): Promise<void> {
      const entry = registry.get(socket.data.connectionId);
      if (!entry) return;
      const { userId, readsChannels } = socket.data;
      const still =
        socket.data.workspaceId === entry.workspaceId &&
        (await options.mayEnter(
          { userId, workspaceId: entry.workspaceId, readsChannels },
          entry.place,
        ));
      if (!still) await takeOut(entry.connectionId, 'removed');
    },

    /** Re-send this instance's entries, so the others keep them. */
    async reannounce(): Promise<void> {
      for (const entry of registry.localEntries(instanceId)) {
        const fresh = registry.touch(entry.connectionId, now());
        if (fresh) await options.publish(upsertGossip(fresh));
      }
    },

    /** Drop other instances' entries gone quiet. */
    async sweep(): Promise<void> {
      await broadcastAll(registry.sweep(instanceId, now()));
    },

    get size(): number {
      return registry.size;
    },
  };
}
