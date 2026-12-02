import { isUuid, type PresenceMessage, type ServerMessage } from '@robis/shared';

/**
 * "Sam is typing…" in a chat channel. Never stored: a client says it is
 * typing, the gateway passes that to the others in the workspace who may
 * read channels, here and on the other gateway instances (over the
 * presence channel), and forgets it. Each person is heard at most once per
 * channel every couple of seconds, however fast they type.
 */

/** How often one person's typing in one channel is passed on, at most. */
export const TYPING_EVERY_MS = 2500;
/** How often one connection's typing is passed on at all, whatever the channel. */
export const TYPING_ANY_MS = 500;
/** Channels one connection is remembered for; the longest ago is forgotten past this. */
export const TYPING_CHANNELS_KEPT = 20;

export type TypingSocket = {
  data: {
    connectionId: string;
    userId: string;
    name: string;
    workspaceId: string | null;
    /** May read the workspace's channels: guests may not, and are not told. */
    readsChannels: boolean;
  };
  send(message: string): unknown;
};

type TypingGossip = Extract<PresenceMessage, { kind: 'typing' }>;

export function typingRelay(options: {
  instanceId: string;
  sockets: () => Iterable<TypingSocket>;
  /** Tells the other gateway instances. */
  publish: (message: TypingGossip) => Promise<void>;
  now?: () => number;
}) {
  // Per connection: when it was last passed on at all, and per channel. Bounded,
  // so made-up channel ids cannot grow it, and dropped whole when it closes.
  const heard = new Map<string, { last: number; channels: Map<string, number> }>();
  const now = options.now ?? Date.now;

  /** Passes typing to this instance's sockets in the workspace, never to the typist's own. */
  function deliver(message: Omit<TypingGossip, 'kind' | 'instanceId'>) {
    const text = JSON.stringify({
      type: 'typing',
      workspaceId: message.workspaceId,
      channelId: message.channelId,
      userId: message.userId,
      name: message.name,
    } satisfies ServerMessage);
    for (const socket of options.sockets()) {
      const { workspaceId, userId, readsChannels } = socket.data;
      if (workspaceId === message.workspaceId && userId !== message.userId && readsChannels) {
        socket.send(text);
      }
    }
  }

  return {
    /** A client says it is typing in `channelId`. */
    async heardFrom(socket: TypingSocket, channelId: string): Promise<void> {
      const { workspaceId, connectionId, userId, name, readsChannels } = socket.data;
      if (!workspaceId || !readsChannels || typeof channelId !== 'string' || !isUuid(channelId)) {
        return;
      }
      const at = now();
      const mine = heard.get(connectionId) ?? {
        last: Number.NEGATIVE_INFINITY,
        channels: new Map(),
      };
      if (at - mine.last < TYPING_ANY_MS) return;
      if (at - (mine.channels.get(channelId) ?? Number.NEGATIVE_INFINITY) < TYPING_EVERY_MS) return;
      const channels = new Map(mine.channels);
      channels.delete(channelId);
      channels.set(channelId, at);
      // A Map keeps insertion order: the first key is the one heard longest ago.
      while (channels.size > TYPING_CHANNELS_KEPT) channels.delete(channels.keys().next().value!);
      heard.set(connectionId, { last: at, channels });
      const message = { workspaceId, channelId, userId, name };
      deliver(message);
      await options.publish({ kind: 'typing', instanceId: options.instanceId, ...message });
    },
    /** Another instance heard someone typing. */
    fromPeer(message: TypingGossip): void {
      if (message.instanceId === options.instanceId) return;
      deliver(message);
    },
    /** A connection closed: its throttle entries go with it. */
    forget(connectionId: string): void {
      heard.delete(connectionId);
    },
    /** How many channels a connection is remembered for (for tests). */
    remembered: (connectionId: string): number => heard.get(connectionId)?.channels.size ?? 0,
  };
}
