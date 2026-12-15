import { z } from 'zod';
import { createMessageSchema, listMessagesQuerySchema, uuid } from '../schemas.ts';
import { messageImage, messageReactionSummary, replyQuote } from './channels.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Direct messages: a conversation between two to eight people in one
 * workspace, read by its current participants and nobody else, admins and
 * owners included. Every route here answers 404, with the same body, to
 * anyone who is not a current participant, to an agent's token and to a
 * personal access token, and to everyone while the workspace has direct
 * messages off: "not yours" and "not there" look alike.
 */

/** New conversations one person may start in a workspace in a day. */
export const DIRECT_STARTS_PER_DAY = 20;

/** Ids stay plain strings: one that is not a conversation is a 404, not a 400. */
const conversationParams = workspaceParams.extend({ conversationId: z.string() });

/** Someone else in a conversation, as its list and header show them. */
const directPerson = z.object({
  id: uuid,
  name: z.string(),
  /** No longer in it: they left, were removed from the workspace, or blocked. */
  left: z.boolean(),
});

const conversation = z.object({
  id: uuid,
  isGroup: z.boolean(),
  /** Everyone in it but you, by name; those gone stay listed, marked. */
  people: z.array(directPerson),
  /** Closed to new words: a pair with someone gone, or a block between them. */
  readOnly: z.boolean(),
  /** Muted by you: its messages wait unread but tell you nothing. */
  muted: z.boolean(),
  /** Messages by others since you last read it, at most 99. */
  unread: z.number().int().nonnegative(),
  lastMessageAt: timestamp,
  createdAt: timestamp,
});

/** A direct message as a participant sees it; never its search vector or storage key. */
const directMessage = z.object({
  id: uuid,
  conversationId: uuid,
  /** Empty for a message that is only a picture. */
  body: z.string(),
  createdAt: timestamp,
  editedAt: timestamp.nullable(),
  authorId: uuid,
  authorName: z.string(),
  image: messageImage.nullable().default(null),
  reactions: z.array(messageReactionSummary).default([]),
  pinnedAt: timestamp.nullable().default(null),
  replyTo: replyQuote.nullable().default(null),
});

export const directContracts = {
  'workspaces.setDirectMessagesEnabled': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct-messages-enabled',
    summary:
      'Turn direct messages on or off for the workspace; owners only, in a browser. Off hides every conversation; none is deleted.',
    params: workspaceParams,
    body: z.object({ enabled: z.boolean() }),
    response: z.object({ directMessagesEnabled: z.boolean() }),
  }),
  'direct.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct',
    summary: 'Your conversations here, the latest first. Only ever your own.',
    params: workspaceParams,
    response: z.object({ conversations: z.array(conversation) }),
  }),
  'direct.start': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/direct',
    summary:
      'Start a conversation with another member; a pair already talking is given its conversation back. Members and up; guests answer but do not start.',
    params: workspaceParams,
    body: z.object({ userIds: z.array(uuid).length(1) }),
    response: z.object({ conversation, created: z.boolean() }),
  }),
  'direct.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct/:conversationId',
    summary: 'One of your conversations.',
    params: conversationParams,
    response: z.object({ conversation }),
  }),
  'direct.messages': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct/:conversationId/messages',
    summary: "A page of a conversation's messages, newest first, with a cursor for the next.",
    params: conversationParams,
    query: listMessagesQuerySchema,
    response: z.object({
      messages: z.array(directMessage),
      nextCursor: z.string().nullable(),
    }),
  }),
  'direct.send': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/direct/:conversationId/messages',
    summary:
      'Write in a conversation, optionally as a reply to one of its messages, which is quoted above it.',
    params: conversationParams,
    body: createMessageSchema.extend({ replyToId: uuid.optional() }),
    status: 201,
    response: z.object({ message: directMessage }),
  }),
  'direct.markRead': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct/:conversationId/read',
    summary: 'Mark a conversation read up to its newest message.',
    params: conversationParams,
    response: z.object({ lastReadAt: timestamp }),
  }),
  'direct.mute': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct/:conversationId/mute',
    summary:
      'Mute a conversation for yourself: its messages wait unread but tell you nothing. Twice is once.',
    params: conversationParams,
    status: 204,
    response: null,
  }),
  'direct.unmute': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/direct/:conversationId/mute',
    summary: 'Unmute a conversation you muted.',
    params: conversationParams,
    status: 204,
    response: null,
  }),
} as const;
