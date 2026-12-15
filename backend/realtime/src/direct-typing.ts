import { isUuid, type PresenceMessage, type ServerMessage } from '@robis/shared';
import {
  TYPING_ANY_MS,
  TYPING_CHANNELS_KEPT,
  TYPING_EVERY_MS,
  type TypingSocket,
} from './typing.ts';

/**
 * "Sam is typing…" in a direct conversation. Unlike a room's, which goes to
 * everyone in the workspace who reads rooms (typing.ts), this goes to the
 * conversation's current participants and nobody else: the gateway asks
 * the database who they are, and passes nothing on for a conversation the
 * typist is not in. Never stored; throttled as a room's is.
 */

type DirectGossip = Extract<PresenceMessage, { kind: 'typing.direct' }>;

export function directTypingRelay(options: {
  instanceId: string;
  sockets: () => Iterable<TypingSocket>;
  /**
   * The conversation's current participants, if `userId` is one of them in
   * a workspace with direct messages on; null otherwise.
   */
  audience: (
    workspaceId: string,
    conversationId: string,
    userId: string,
  ) => Promise<string[] | null>;
  publish: (message: DirectGossip) => Promise<void>;
  now?: () => number;
}) {
  const heard = new Map<string, { last: number; conversations: Map<string, number> }>();
  const now = options.now ?? Date.now;

  /** To this instance's sockets of the participants, never the typist's own. */
  function deliver(message: Omit<DirectGossip, 'kind' | 'instanceId'>) {
    const to = new Set(message.to);
    const text = JSON.stringify({
      type: 'typing.direct',
      workspaceId: message.workspaceId,
      conversationId: message.conversationId,
      userId: message.userId,
      name: message.name,
    } satisfies ServerMessage);
    for (const socket of options.sockets()) {
      const { workspaceId, userId } = socket.data;
      if (workspaceId === message.workspaceId && userId !== message.userId && to.has(userId)) {
        socket.send(text);
      }
    }
  }

  /** Whether this connection may be heard in this conversation now, by the throttle alone. */
  function due(connectionId: string, conversationId: string): boolean {
    const at = now();
    const mine = heard.get(connectionId) ?? {
      last: Number.NEGATIVE_INFINITY,
      conversations: new Map<string, number>(),
    };
    if (at - mine.last < TYPING_ANY_MS) return false;
    const before = mine.conversations.get(conversationId) ?? Number.NEGATIVE_INFINITY;
    if (at - before < TYPING_EVERY_MS) return false;
    const conversations = new Map(mine.conversations);
    conversations.delete(conversationId);
    conversations.set(conversationId, at);
    while (conversations.size > TYPING_CHANNELS_KEPT) {
      conversations.delete(conversations.keys().next().value!);
    }
    heard.set(connectionId, { last: at, conversations });
    return true;
  }

  return {
    async heardFrom(socket: TypingSocket, conversationId: unknown): Promise<void> {
      const { workspaceId, connectionId, userId, name } = socket.data;
      if (!workspaceId || typeof conversationId !== 'string' || !isUuid(conversationId)) return;
      if (!due(connectionId, conversationId)) return;
      const to = await options.audience(workspaceId, conversationId, userId);
      if (!to) return;
      const message = { workspaceId, conversationId, userId, name, to };
      deliver(message);
      await options.publish({ kind: 'typing.direct', instanceId: options.instanceId, ...message });
    },
    fromPeer(message: DirectGossip): void {
      if (message.instanceId === options.instanceId) return;
      deliver(message);
    },
    forget(connectionId: string): void {
      heard.delete(connectionId);
    },
  };
}
