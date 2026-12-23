import { z } from 'zod';
import { MESSAGE_REACTIONS } from '../limits.ts';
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
/** The most people in one conversation, its starter included; a group is three or more. */
export const DIRECT_GROUP_MAX = 8;
/** Messages before a reported one that its reporter may tick to send along. */
export const DIRECT_REPORT_CONTEXT_MAX = 5;
/** The longest note a reporter may add. */
const REPORT_NOTE_MAX = 1000;
/** The longest retention an owner may set, in days: ten years. */
export const DIRECT_RETENTION_DAYS_MAX = 3650;
/** Minutes a link to download your own direct messages works for, once. */
export const DIRECT_DOWNLOAD_MINUTES = 5;
/** The most messages one download holds: one file the server builds in memory. */
export const DIRECT_DOWNLOAD_MAX_MESSAGES = 50_000;
/** The longest search a person may type. */
const SEARCH_QUERY_MAX = 200;

/**
 * An id that names a person or a message, lower-cased as it comes in:
 * Postgres reads either case as the same uuid, so every comparison made in
 * code (yourself, the same person twice, a pair's key) must too.
 */
const anId = uuid.transform((value) => value.toLowerCase());

const directMessageBody = z.object({ body: createMessageSchema.shape.body });

/** Ids stay plain strings: one that is not a conversation is a 404, not a 400. */
const conversationParams = workspaceParams.extend({ conversationId: z.string() });
/** A message's id, plain for the same reason. */
const directMessageParams = workspaceParams.extend({ messageId: z.string() });
const directReactionParams = directMessageParams.extend({ reaction: z.enum(MESSAGE_REACTIONS) });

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
  /** By someone you blocked: folded away until you choose to look. */
  fromBlocked: z.boolean().default(false),
});

/** Someone you blocked here. */
const directBlock = z.object({ userId: uuid, name: z.string(), createdAt: timestamp });

/** A report as the admins' queue shows it: the copied words, never the conversation. */
const directReport = z.object({
  id: uuid,
  createdAt: timestamp,
  /** Null once their account is gone. */
  reporterName: z.string().nullable(),
  reportedUserId: uuid,
  reportedName: z.string(),
  note: z.string().nullable(),
  messages: z.array(
    z.object({
      authorName: z.string(),
      body: z.string(),
      createdAt: timestamp,
      /** It carried a picture; a report copies words only. */
      picture: z.boolean(),
      reported: z.boolean(),
    }),
  ),
  resolvedAt: timestamp.nullable(),
  resolvedByName: z.string().nullable(),
});
const reportParams = workspaceParams.extend({ reportId: z.string() });
const blockParams = workspaceParams.extend({
  userId: z.string().transform((value) => value.toLowerCase()),
});

/** A pinned message, with who pinned it; null once their account is gone. */
const directPin = directMessage.extend({
  pinnedAt: timestamp,
  pinnedByName: z.string().nullable(),
});

/** One of your messages a search found: an excerpt, its matched words marked, never markup. */
const directSearchHit = z.object({
  messageId: uuid,
  conversationId: uuid,
  authorName: z.string(),
  parts: z.array(z.object({ text: z.string(), match: z.boolean() })),
  createdAt: timestamp,
});

export const directContracts = {
  'workspaces.setDirectRetention': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct-retention',
    summary: `Keep direct messages here for a number of days (1 to ${DIRECT_RETENTION_DAYS_MAX}), or until their authors delete them (null). Older ones are deleted within the hour, pictures and all, and so are reports resolved longer ago than that (90 days where no period is set). Owners only, in a browser.`,
    params: workspaceParams,
    body: z.object({
      days: z.number().int().min(1).max(DIRECT_RETENTION_DAYS_MAX).nullable(),
    }),
    response: z.object({ directRetentionDays: z.number().int().nullable() }),
  }),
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
      'Start a conversation: with one other member, a pair already talking is given its conversation back; with two to seven, a new group every time, so nobody reads words written before they were in it. Members and up; guests answer but do not start.',
    params: workspaceParams,
    body: z.object({
      userIds: z
        .array(anId)
        .min(1)
        .max(DIRECT_GROUP_MAX - 1),
    }),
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
    body: directMessageBody.extend({ replyToId: anId.optional() }),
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
  'direct.markUnread': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct/:conversationId/unread',
    summary:
      'Mark a conversation unread from one of its messages, for yourself: it and what came after count as unread again, to come back to.',
    params: conversationParams,
    body: z.object({ messageId: anId }),
    response: z.object({
      lastReadAt: timestamp,
      unread: z.number().int().nonnegative(),
    }),
  }),
  'direct.leave': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/direct/:conversationId/leave',
    summary:
      'Leave a conversation: it is gone from your list for good and nothing more reaches you. Your words stay for the others; a pair, or a group left with one person, turns read-only.',
    params: conversationParams,
    status: 204,
    response: null,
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
  'direct.createImage': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/direct/:conversationId/images',
    summary:
      'Send a picture in a conversation as its own message; re-encoded and stripped of metadata, within the workspace’s storage limit. Served to its participants only.',
    params: conversationParams,
    rawBody: 'image/*',
    status: 201,
    response: z.object({ message: directMessage }),
  }),
  'direct.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/direct-messages/:messageId',
    summary: 'Change the words of your own direct message; it is marked as edited.',
    params: directMessageParams,
    body: directMessageBody,
    response: z.object({ message: directMessage }),
  }),
  'direct.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/direct-messages/:messageId',
    summary:
      'Delete your own direct message, and its picture. Nobody else may, admins and owners included.',
    params: directMessageParams,
    status: 204,
    response: null,
  }),
  'direct.react': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct-messages/:messageId/reactions/:reaction',
    summary: 'Add your reaction to a direct message; adding it twice is one.',
    params: directReactionParams,
    response: z.object({ reactions: z.array(messageReactionSummary) }),
  }),
  'direct.unreact': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/direct-messages/:messageId/reactions/:reaction',
    summary: 'Take your reaction off a direct message.',
    params: directReactionParams,
    response: z.object({ reactions: z.array(messageReactionSummary) }),
  }),
  'direct.pin': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct-messages/:messageId/pin',
    summary: 'Pin a message to its conversation for everyone in it.',
    params: directMessageParams,
    response: z.object({ message: directMessage }),
  }),
  'direct.unpin': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/direct-messages/:messageId/pin',
    summary: 'Take a pin off a message in your conversation.',
    params: directMessageParams,
    response: z.object({ message: directMessage }),
  }),
  'direct.pins': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct/:conversationId/pins',
    summary: "A conversation's pinned messages, the latest pinned first.",
    params: conversationParams,
    response: z.object({ pins: z.array(directPin) }),
  }),
  'direct.readers': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct/:conversationId/readers',
    summary:
      'How far each other person still in your conversation has read it, for read receipts: when they last read it, newest first. Nobody you blocked or who blocked you is listed.',
    params: conversationParams,
    response: z.object({
      readers: z.array(z.object({ userId: uuid, lastReadAt: timestamp })),
    }),
  }),
  'direct.search': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct/search',
    summary:
      'Search your own conversations here, the latest first. Only ever yours: workspace search never includes direct messages.',
    params: workspaceParams,
    query: z.object({ q: z.string().trim().min(1).max(SEARCH_QUERY_MAX) }),
    response: z.object({ results: z.array(directSearchHit) }),
  }),
  'direct.downloadLink': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/direct/download',
    summary: `A download address for your own direct messages here as JSON: it works once, for ${DIRECT_DOWNLOAD_MINUTES} minutes, and only in your own browser session. Pictures are marked, not included. Refused (409) past ${DIRECT_DOWNLOAD_MAX_MESSAGES} messages.`,
    params: workspaceParams,
    status: 201,
    response: z.object({ url: z.string(), expiresAt: timestamp }),
  }),
  'direct.blocks': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct/blocks',
    summary: 'The people you blocked here. Nobody else sees it.',
    params: workspaceParams,
    response: z.object({ blocks: z.array(directBlock) }),
  }),
  'direct.block': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct/blocks/:userId',
    summary:
      'Block someone in direct messages here: no new conversation either way, your 1:1 with them closes, their words in a group fold away and nothing of theirs tells you. They are not told. Twice is once.',
    params: blockParams,
    status: 204,
    response: null,
  }),
  'direct.unblock': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/direct/blocks/:userId',
    summary: 'Unblock someone. A 1:1 the block closed stays closed; a new one starts afresh.',
    params: blockParams,
    status: 204,
    response: null,
  }),
  'direct.report': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/direct-messages/:messageId/report',
    summary: `Report someone else's direct message to the workspace's admins: a copy of it, and of up to ${DIRECT_REPORT_CONTEXT_MAX} of the messages just before it that you tick, goes to their queue. Pictures are not copied.`,
    params: directMessageParams,
    body: z.object({
      includeIds: z.array(anId).max(DIRECT_REPORT_CONTEXT_MAX).default([]),
      note: z.string().trim().max(REPORT_NOTE_MAX).optional(),
    }),
    status: 201,
    response: z.object({ reportId: uuid }),
  }),
  'direct.reports': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/direct-reports',
    summary:
      'Reports of direct messages, open first and then the latest: what participants chose to show. Admins and owners, in a browser.',
    params: workspaceParams,
    response: z.object({ reports: z.array(directReport) }),
  }),
  'direct.resolveReport': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/direct-reports/:reportId/resolve',
    summary: 'Mark a report dealt with. Admins and owners, in a browser.',
    params: reportParams,
    response: z.object({ report: directReport }),
  }),
} as const;
