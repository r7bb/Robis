import { meetingSoonSaying } from '@robis/shared';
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
    /** What an issue was just made to wait on, for an issue_blocked note. */
    blockerKey?: string;
    blockerTitle?: string;
    /** The day an issue or a release is due (YYYY-MM-DD), for its note. */
    dueOn?: string;
    /** The day a cycle ends (YYYY-MM-DD), for a cycle_ending note. */
    endsOn?: string;
    /** A post on the feed (a mention in it, or in a comment on it). */
    postId?: string;
    /** A direct conversation of the reader's: its page, never its words. */
    conversationId?: string;
    /** A meeting, and for a heads-up the occurrence it is about (ISO instants). */
    meetingId?: string;
    startsAt?: string;
    endsAt?: string;
    /** Set on a heads-up once its meeting is called off or moved. */
    overtaken?: 'canceled' | 'moved';
  };
};

const MEETING_DID: Record<string, string> = {
  moved: 'moved',
  changed: 'changed',
  canceled: 'called off',
};

/**
 * A day a note is about (an issue or a release due, a cycle ending), as the
 * note is read rather than as it was sent: it comes the morning before, so
 * by the next day it is today. An older note that does not carry its day is
 * tomorrow, as it always said.
 */
export function relativeDay(day: unknown, today: string): 'later' | 'tomorrow' | 'today' | 'past' {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return 'tomorrow';
  const days = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
  if (days > 1) return 'later';
  if (days === 1) return 'tomorrow';
  return days === 0 ? 'today' : 'past';
}

const DUE_SAYING = {
  later: 'Due soon:',
  tomorrow: 'Due tomorrow:',
  today: 'Due today:',
  past: 'Was due:',
} as const;

/** An issue due, said as the entry is read. */
export function dueSaying(dueOn: string | undefined, today: string): string {
  return DUE_SAYING[relativeDay(dueOn, today)];
}

/**
 * Where a message nobody has answered was written, said as the notice
 * reads: "in #design" for a room, "to Ana" for a direct conversation.
 */
function noAnswerPlace(item: Item): { to: 'in' | 'to'; place: string } {
  const direct = Boolean(item.payload.conversationId);
  return {
    to: direct ? 'to' : 'in',
    place: item.payload.title ?? (direct ? 'your conversation' : 'chat'),
  };
}

/** "No one has answered your message in #design yet": a reminder you asked for. */
export function noAnswerSentence(item: Item): string {
  const { to, place } = noAnswerPlace(item);
  return `No one has answered your message ${to} ${place} yet`;
}

/**
 * What Robis says itself, with nobody as the actor: a reminder you set,
 * your message nobody has answered, an issue of yours due tomorrow, and a
 * meeting about to start ("Design review starts in 9 minutes", worked out
 * as it is read). Null for anything someone did.
 */
function robisSays(
  item: Item,
  today: string,
  now: number,
): ReturnType<typeof describeNotification> | null {
  const { payload } = item;
  if (item.kind === 'meeting_soon') {
    return {
      actor: payload.title ?? 'A meeting',
      did: meetingSoonSaying(payload.startsAt ?? '', payload.endsAt, now, payload.overtaken),
      subject: null,
      body: undefined,
    };
  }
  if (item.kind === 'no_answer') {
    const { to, place } = noAnswerPlace(item);
    return {
      actor: 'No one',
      did: `has answered your message ${to}`,
      subject: place,
      body: undefined,
    };
  }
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

/**
 * Kinds that name an issue and what was done about it, said the same way:
 * given to you; arrived in triage in your week on the rota; an agent's
 * proposed change waiting for your yes; a review that has waited for days.
 */
const ABOUT_ISSUE: Readonly<Record<string, string>> = {
  assignment: 'gave you',
  triage_arrival: 'filed into triage, your week to decide:',
  proposal: 'proposes a change to',
  review_chase: 'asks about',
  issue_unblocked: 'finished what was blocking',
  issue_blocked: 'blocked',
  board_issue: 'added',
};

/** Kinds whose own words say what happened, rather than the issue's title. */
const SAYS_ITS_OWN: ReadonlySet<string> = new Set(['proposal', 'review_chase']);

/**
 * What a line about an issue says under its key: a proposal's own words
 * say the change, a freed issue that it can start, the others its title.
 */
function issueBody(item: Item): string | undefined {
  const { payload } = item;
  if (SAYS_ITS_OWN.has(item.kind) && payload.body) return payload.body;
  if (item.kind === 'issue_unblocked') return `${payload.issueTitle ?? 'It'} can start now`;
  if (item.kind === 'issue_blocked') return waitsOnLine(payload);
  if (item.kind === 'board_issue') return onBoardLine(payload);
  return payload.issueTitle ?? undefined;
}

/** "Now waits on REL-2: Settle the schema", for an issue just made to wait. */
function waitsOnLine(payload: Item['payload']): string {
  const blocker = payload.blockerKey ?? 'another issue';
  return `Now waits on ${blocker}${payload.blockerTitle ? `: ${payload.blockerTitle}` : ''}`;
}

/** "On Web App: Fix the login loop", for an issue new on a board the reader watches. */
function onBoardLine(payload: Item['payload']): string | undefined {
  if (!payload.title) return payload.issueTitle ?? undefined;
  return `On ${payload.title}${payload.issueTitle ? `: ${payload.issueTitle}` : ''}`;
}

function issueLine(item: Item, actor: string) {
  const did = ABOUT_ISSUE[item.kind];
  if (!did) return null;
  return { actor, did, subject: item.payload.issueKey ?? null, body: issueBody(item) };
}

/** Where a question marked as asked before was first asked, when known. */
function firstAsked(title: string | undefined): string | undefined {
  return title ? `First asked in ${title}` : undefined;
}

export function describeNotification(
  item: Item,
  today: string = localToday(),
  now: number = Date.now(),
): {
  actor: string;
  did: string;
  subject: string | null;
  body: string | undefined;
} {
  const own = robisSays(item, today, now);
  if (own) return own;
  const actor = item.actorName ?? 'Someone';
  const { payload } = item;
  const aboutIssue = issueLine(item, actor);
  if (aboutIssue) return aboutIssue;
  switch (item.kind) {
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
    case 'update_draft':
      return {
        actor,
        did: 'drafted the weekly update for',
        subject: payload.title ?? 'a board',
        body: payload.body,
      };
    case 'ask':
      return {
        actor,
        did: 'asked you in',
        subject: payload.title ?? 'chat',
        body: payload.excerpt,
      };
    case 'story_reply':
      // The words are kept with the story, which shows them while it lasts.
      return { actor, did: 'replied to your story', subject: '', body: undefined };
    case 'direct_message':
      // Who, never what: the words stay in the conversation.
      return { actor, did: 'sent you a message', subject: '', body: undefined };
    case 'space_duplicate':
      return {
        actor,
        did: 'marked as asked before',
        subject: payload.title ?? 'your question',
        body: firstAsked(payload.body),
      };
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

/** A direct conversation, at one of its messages when the entry is about one. */
function directPlace(ws: string, conversationId: string, messageId: string | undefined): string {
  const at = messageId ? `#message-${messageId}` : '';
  return `${ws}/direct?c=${encodeURIComponent(conversationId)}${at}`;
}

/** Where an entry about an issue, a meeting, a thread or a cycle leads. */
export function notificationHref(item: Item): string {
  const { payload, workspaceId } = item;
  if (!workspaceId) return '/workspaces';
  const ws = `/workspaces/${workspaceId}`;
  // The first place this entry names, most particular first.
  const places: (string | null)[] = [
    payload.conversationId ? directPlace(ws, payload.conversationId, payload.messageId) : null,
    // An arrival in triage opens the inbox, where it is decided.
    item.kind === 'triage_arrival' && payload.projectId
      ? `${ws}/projects/${payload.projectId}/triage`
      : null,
    // A weekly update draft opens its board, where the draft waits above the updates.
    item.kind === 'update_draft' && payload.projectId
      ? `${ws}/projects/${payload.projectId}`
      : null,
    issuePlace(ws, payload),
    payload.channelId && payload.messageId
      ? messageHref(workspaceId, payload.channelId, payload.messageId)
      : null,
    threadPlace(ws, payload),
    // A mention in a post, or in a comment on one: the feed, at the post.
    payload.postId ? `${ws}/feed#post-${payload.postId}` : null,
    payload.releaseId ? `${ws}/releases` : null,
    // A meeting changed or about to start: the meetings page, at that meeting.
    payload.meetingId ? `${ws}/meetings#meeting-${encodeURIComponent(payload.meetingId)}` : null,
    payload.cycleId && payload.projectId
      ? boardHref(workspaceId, payload.projectId, { filter: { cycleId: payload.cycleId } })
      : null,
  ];
  return places.find((place) => place !== null) ?? ws;
}
