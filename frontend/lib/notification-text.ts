import { localToday } from './due-date.ts';
import { boardHref, messageHref } from './links.ts';

/**
 * What an inbox entry says about something done to you (C3): who did it,
 * what they did, and to what. Invitations and nudges speak for themselves
 * and are worded where they are shown.
 */

type Item = {
  kind: string;
  workspaceId: string | null;
  actorName: string | null;
  payload: {
    issueId?: string;
    /** A comment on that issue, to open the issue at. */
    commentId?: string;
    issueKey?: string | null;
    issueTitle?: string | null;
    excerpt?: string;
    title?: string;
    /** A meeting's change, or what triage decided: accepted, declined or duplicate. */
    change?: string;
    body?: string;
    threadId?: string;
    replyId?: string;
    cycleId?: string;
    projectId?: string;
    releaseId?: string;
    channelId?: string;
    messageId?: string;
    /** The day an issue is due (YYYY-MM-DD), for an issue_due entry. */
    dueOn?: string;
    /** A post on the feed (a mention in it, or in a comment on it). */
    postId?: string;
  };
};

const MEETING_DID: Record<string, string> = {
  moved: 'moved',
  changed: 'changed',
  canceled: 'called off',
};

/**
 * An issue due, said as the entry is read rather than as it was sent: the
 * note comes the morning before, so by the next day it is due today. An
 * older entry that does not carry its day says tomorrow, as it always did.
 */
export function dueSaying(dueOn: string | undefined, today: string): string {
  if (!dueOn) return 'Due tomorrow:';
  const days = Math.round(
    (Date.parse(`${dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
  if (days > 1) return 'Due soon:';
  if (days === 1) return 'Due tomorrow:';
  if (days === 0) return 'Due today:';
  return 'Was due:';
}

/**
 * What Robis says itself, with nobody as the actor: a reminder you set,
 * and an issue of yours due tomorrow. Null for anything someone did.
 */
function robisSays(item: Item, today: string): ReturnType<typeof describeNotification> | null {
  const { payload } = item;
  if (item.kind === 'reminder') {
    return {
      actor: 'Reminder',
      did: 'about',
      subject: payload.issueKey ?? payload.title ?? null,
      body: payload.issueTitle ?? payload.excerpt,
    };
  }
  if (item.kind === 'issue_due') {
    return {
      actor: dueSaying(payload.dueOn, today),
      did: '',
      subject: payload.issueKey ?? null,
      body: payload.issueTitle ?? undefined,
    };
  }
  return null;
}

export function describeNotification(
  item: Item,
  today: string = localToday(),
): {
  actor: string;
  did: string;
  subject: string | null;
  body: string | undefined;
} {
  const own = robisSays(item, today);
  if (own) return own;
  const actor = item.actorName ?? 'Someone';
  const { payload } = item;
  switch (item.kind) {
    case 'assignment':
      return {
        actor,
        did: 'gave you',
        subject: payload.issueKey ?? null,
        body: payload.issueTitle ?? undefined,
      };
    case 'issue_comment':
      return {
        actor,
        did: 'commented on',
        subject: payload.issueKey ?? null,
        body: payload.excerpt,
      };
    case 'meeting':
      return {
        actor,
        did: MEETING_DID[payload.change ?? 'changed'] ?? 'changed',
        subject: payload.title ?? 'a meeting',
        body: undefined,
      };
    case 'space_reply':
      return {
        actor,
        did: 'replied in',
        subject: payload.title ?? 'a thread',
        body: payload.excerpt,
      };
    case 'triage_outcome':
      return { actor, ...triageOutcome(payload) };
    case 'triage_arrival':
      // Your week on the rota: what arrived, and who filed it.
      return {
        actor,
        did: 'filed into triage, your week to decide:',
        subject: payload.issueKey ?? null,
        body: payload.issueTitle ?? undefined,
      };
    case 'story_reply':
      // The words are kept with the story, which shows them while it lasts.
      return { actor, did: 'replied to your story', subject: '', body: undefined };
    case 'space_answer':
      return {
        actor,
        did: 'marked your reply as the answer to',
        subject: payload.title ?? 'a question',
        body: undefined,
      };
    default:
      return {
        actor,
        did: 'mentioned you',
        // A mention on the feed names its place ("a post"); one on an issue, the issue.
        subject: payload.issueKey ?? payload.title ?? null,
        body: payload.excerpt,
      };
  }
}

/** What triage decided about an issue the reader filed, and what to say under it. */
function triageOutcome(payload: Item['payload']) {
  const subject = payload.issueKey ?? null;
  if (payload.change === 'accepted') {
    return { did: 'accepted onto the board', subject, body: payload.issueTitle ?? undefined };
  }
  if (payload.change === 'duplicate') {
    return {
      did: 'marked a copy',
      subject,
      body: payload.excerpt ? `A copy of ${payload.excerpt}` : (payload.issueTitle ?? undefined),
    };
  }
  return { did: 'declined', subject, body: payload.body ?? payload.issueTitle ?? undefined };
}

/** An issue, at a comment on it when the entry is about one. */
function issuePlace(ws: string, payload: Item['payload']): string | null {
  if (!payload.issueId) return null;
  const comment = payload.commentId ? `#comment-${payload.commentId}` : '';
  return `${ws}/issues/${payload.issueId}${comment}`;
}

/** A thread in a space, at a reply in it when the entry is about one. */
function threadPlace(ws: string, payload: Item['payload']): string | null {
  if (!payload.threadId) return null;
  const reply = payload.replyId ? `#reply-${payload.replyId}` : '';
  return `${ws}/spaces/threads/${payload.threadId}${reply}`;
}

/** Where an entry about an issue, a meeting, a thread or a cycle leads. */
export function notificationHref(item: Item): string {
  const { payload, workspaceId } = item;
  if (!workspaceId) return '/workspaces';
  const ws = `/workspaces/${workspaceId}`;
  // The first place this entry names, most particular first.
  const places: (string | null)[] = [
    // An arrival in triage opens the inbox, where it is decided.
    item.kind === 'triage_arrival' && payload.projectId
      ? `${ws}/projects/${payload.projectId}/triage`
      : null,
    issuePlace(ws, payload),
    payload.channelId && payload.messageId
      ? messageHref(workspaceId, payload.channelId, payload.messageId)
      : null,
    threadPlace(ws, payload),
    // A mention in a post, or in a comment on one: the feed, at the post.
    payload.postId ? `${ws}/feed#post-${payload.postId}` : null,
    payload.releaseId ? `${ws}/releases` : null,
    payload.cycleId && payload.projectId
      ? boardHref(workspaceId, payload.projectId, { filter: { cycleId: payload.cycleId } })
      : null,
  ];
  return places.find((place) => place !== null) ?? ws;
}
