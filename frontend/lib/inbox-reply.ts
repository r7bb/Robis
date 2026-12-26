import {
  COMMENT_MAX_LENGTH,
  can,
  MESSAGE_MAX_LENGTH,
  type Permission,
  POST_COMMENT_MAX_LENGTH,
  type Role,
  SPACE_REPLY_MAX_LENGTH,
} from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate, type Vars } from './i18n/translate.ts';
import { messageHref } from './links.ts';

/**
 * Answering someone straight from the inbox: which entries can be answered,
 * where the answer goes, who may send it, and where "Sent" leads. Only what
 * the entry itself carries is used, so no entry needs a trip to the server
 * to know where its answer belongs. No React, so it is tested alone.
 */

/** Where an answer from the inbox is posted. */
export type ReplyTarget =
  /** A new comment on the issue the mention or comment was on. */
  | { place: 'issue'; workspaceId: string; issueId: string; issueKey: string | null }
  /** A reply in a chat room to the message that named or asked the reader. */
  | {
      place: 'room';
      workspaceId: string;
      channelId: string;
      messageId: string;
      roomName: string | null;
    }
  /** A message in the direct conversation the notice is about. */
  | { place: 'direct'; workspaceId: string; conversationId: string; name: string | null }
  /** A reply in a space's thread, under the reply the notice is about if there is one. */
  | {
      place: 'thread';
      workspaceId: string;
      threadId: string;
      parentId: string | null;
      title: string | null;
    }
  /** A comment on the feed post the mention was in. */
  | { place: 'post'; workspaceId: string; postId: string };

type Answerable = {
  kind: string;
  workspaceId: string | null;
  actorName: string | null;
  payload: Readonly<Record<string, unknown>>;
};

/** A payload field that is a non-empty string, or null: payloads come from the server, unchecked. */
function word(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Someone said something here and named the reader: a comment, a chat message, a thread or a post. */
function mentionTarget(workspaceId: string, payload: Answerable['payload']): ReplyTarget | null {
  const issueId = word(payload.issueId);
  if (issueId) return { place: 'issue', workspaceId, issueId, issueKey: word(payload.issueKey) };
  const room = roomTarget(workspaceId, payload);
  if (room) return room;
  const thread = threadTarget(workspaceId, payload);
  if (thread) return thread;
  const postId = word(payload.postId);
  return postId ? { place: 'post', workspaceId, postId } : null;
}

function roomTarget(workspaceId: string, payload: Answerable['payload']): ReplyTarget | null {
  const channelId = word(payload.channelId);
  const messageId = word(payload.messageId);
  if (!channelId || !messageId) return null;
  return { place: 'room', workspaceId, channelId, messageId, roomName: word(payload.title) };
}

function threadTarget(workspaceId: string, payload: Answerable['payload']): ReplyTarget | null {
  const threadId = word(payload.threadId);
  if (!threadId) return null;
  return {
    place: 'thread',
    workspaceId,
    threadId,
    parentId: word(payload.replyId),
    title: word(payload.title),
  };
}

/**
 * Where an answer to this entry goes, or null when it cannot be answered
 * from the inbox: a kind where nobody said anything to the reader (a due
 * date, a meeting, an assignment), or one whose payload does not say where
 * it was said. A story's reply is left out: its words go with the story.
 */
export function replyTargetOf(item: Answerable): ReplyTarget | null {
  const { workspaceId, payload } = item;
  if (!workspaceId) return null;
  switch (item.kind) {
    case 'mention':
      return mentionTarget(workspaceId, payload);
    case 'issue_comment': {
      const issueId = word(payload.issueId);
      return issueId
        ? { place: 'issue', workspaceId, issueId, issueKey: word(payload.issueKey) }
        : null;
    }
    case 'ask':
      return roomTarget(workspaceId, payload);
    case 'space_reply':
      return threadTarget(workspaceId, payload);
    case 'direct_message': {
      const conversationId = word(payload.conversationId);
      return conversationId
        ? { place: 'direct', workspaceId, conversationId, name: item.actorName }
        : null;
    }
    default:
      return null;
  }
}

/**
 * What the server asks of the writer in each place, as its own route does.
 * A direct conversation asks only that you are in it: a guest answers.
 */
const NEEDS: Record<ReplyTarget['place'], Permission | null> = {
  issue: 'comment:create',
  room: 'message:create',
  thread: 'post:comment',
  post: 'post:comment',
  direct: null,
};

/** Whether someone with this role here may send the answer; never while the role is unknown. */
export function mayReplyTo(target: ReplyTarget, role: Role | undefined): boolean {
  if (role === undefined) return false;
  const needs = NEEDS[target.place];
  return needs === null || can(role, needs);
}

/** The most each place's own box takes, as its contract does. */
const MAX_LENGTH: Record<ReplyTarget['place'], number> = {
  issue: COMMENT_MAX_LENGTH,
  room: MESSAGE_MAX_LENGTH,
  direct: MESSAGE_MAX_LENGTH,
  thread: SPACE_REPLY_MAX_LENGTH,
  post: POST_COMMENT_MAX_LENGTH,
};

export function replyMaxLengthOf(target: ReplyTarget): number {
  return MAX_LENGTH[target.place];
}

/** What the box is called, saying where the answer goes: "Reply in #design". */
export function replyLabelOf(target: ReplyTarget, locale: Locale = 'en'): string {
  const say = (key: MessageKey, vars?: Vars) => translate(locale, key, vars);
  switch (target.place) {
    case 'issue':
      return target.issueKey
        ? say('inboxReply.onIssue', { key: target.issueKey })
        : say('inboxReply.onTheIssue');
    case 'room':
      return target.roomName
        ? say('inboxReply.in', { name: target.roomName })
        : say('inboxReply.inTheRoom');
    case 'direct':
      return target.name
        ? say('inboxReply.to', { name: target.name })
        : say('inboxReply.inTheConversation');
    case 'thread':
      return target.title
        ? say('inboxReply.in', { name: target.title })
        : say('inboxReply.inTheThread');
    case 'post':
      return say('inboxReply.onThePost');
  }
}

/** Where the answer can be seen once sent, at the answer itself where the page marks one. */
export function sentHrefOf(target: ReplyTarget, sentId: string): string {
  const ws = `/workspaces/${target.workspaceId}`;
  switch (target.place) {
    case 'issue':
      return `${ws}/issues/${target.issueId}#comment-${sentId}`;
    case 'room':
      return messageHref(target.workspaceId, target.channelId, sentId);
    case 'direct':
      return `${ws}/direct?c=${encodeURIComponent(target.conversationId)}#message-${sentId}`;
    case 'thread':
      return `${ws}/spaces/threads/${target.threadId}#reply-${sentId}`;
    case 'post':
      return `${ws}/feed#post-${target.postId}`;
  }
}

/**
 * A failed send in plain words. Refused because the reader may no longer
 * write there, or it is gone (403, 404, both said alike so neither gives
 * away which); asked to slow down; refused for a reason the server words
 * itself ("This thread is full"); or not sent at all, the words kept.
 */
export function replyErrorWords(error: unknown, locale: Locale = 'en'): string {
  const status = (error as { status?: unknown } | null)?.status;
  const message = (error as { message?: unknown } | null)?.message;
  const notSent = translate(locale, 'inboxReply.notSent');
  if (typeof status !== 'number' || status >= 500 || status === 408) return notSent;
  if (status === 403 || status === 404) return translate(locale, 'inboxReply.gone');
  if (status === 429) return translate(locale, 'inboxReply.tooMany');
  return typeof message === 'string' && message ? message : notSent;
}
