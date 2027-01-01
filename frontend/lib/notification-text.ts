import { meetingSoonState } from '@robis/shared';
import { localToday } from './due-date.ts';
import { formatTimeOfDay } from './i18n/format.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate, translatePlural, type Vars } from './i18n/translate.ts';
import { boardHref, messageHref } from './links.ts';

/** Words in the reader's language: `say('note.someone')`. */
type Say = (key: MessageKey, vars?: Vars) => string;
const sayIn =
  (locale: Locale): Say =>
  (key, vars) =>
    translate(locale, key, vars);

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
    /**
     * The day an issue or a release is due, or a meeting's papers (YYYY-MM-DD),
     * for its note; null on a document to confirm with no day set.
     */
    dueOn?: string | null;
    /** The day a cycle ends (YYYY-MM-DD), for a cycle_ending note. */
    endsOn?: string;
    /** A document, for a comment on it (or a mention in one). */
    documentId?: string;
    /** A post on the feed (a mention in it, or in a comment on it). */
    postId?: string;
    /** A direct conversation of the reader's: its page, never its words. */
    conversationId?: string;
    /** A meeting, and for a heads-up the occurrence it is about (ISO instants). */
    meetingId?: string;
    /** A "find a time" poll the reader is asked to answer. */
    pollId?: string;
    startsAt?: string;
    endsAt?: string;
    /** Set on a heads-up once its meeting is called off or moved. */
    overtaken?: 'canceled' | 'moved';
    /** A decision, for a revisit day come or one replaced (`title` is then its key and title). */
    decisionId?: string;
    decisionKey?: string;
    /** The day its owner set to look at a decision again (YYYY-MM-DD). */
    revisitOn?: string;
    /** A reimbursement request (`title` its purpose, `body` its seat or the reason it went back). */
    reimbursementId?: string;
    /**
     * A sign-up sheet (`title` its title, `body` the shift), for a place moved
     * up into, or the day before the shift (`change` "tomorrow"), with the
     * shift's times ("HH:MM") and the sheet's place when it has them.
     */
    sheetId?: string;
    shiftFrom?: string;
    shiftTo?: string;
    place?: string;
    /**
     * A written resolution (`title` its opening words), opened for your seat,
     * closing within a day while your seat has not answered, or settled.
     */
    resolutionId?: string;
    /** A risk in the register (`title` its title), for someone made its owner. */
    riskId?: string;
    riskKey?: string;
    /** A survey (`title` its title) you are asked to answer, or reminded to. */
    surveyId?: string;
    /** A delegation of authority (`title` what is delegated), made to you or your seat. */
    delegationId?: string;
    /** A meeting's papers sent (`papers_sent`): how many of them the reader may open. */
    papers?: number;
    /**
     * The agenda item whose paper is due tomorrow (`paper_due`), or whose
     * paper its presenter added (`paper_added`): `body` is its title, none
     * for a closed session item.
     */
    itemId?: string;
  };
};

const MEETING_DID: Record<string, MessageKey> = {
  moved: 'note.meeting.moved',
  changed: 'note.meeting.changed',
  canceled: 'note.meeting.canceled',
  poll: 'note.meeting.poll',
  scheduled: 'note.meeting.scheduled',
  resolution_open: 'note.meeting.resolutionOpen',
  papers_sent: 'note.meeting.papersSent',
  paper_added: 'note.meeting.paperAdded',
  paper_changed: 'note.meeting.paperChanged',
};

/** A written resolution closing soon, or how one ended: Robis says so itself, nobody to name. */
const RESOLUTION_BY_ROBIS: Record<string, MessageKey> = {
  resolution_closing: 'note.resolution.closing',
  resolution_passed: 'note.resolution.passed',
  resolution_failed: 'note.resolution.failed',
  resolution_lapsed: 'note.resolution.lapsed',
};

/** Asked to confirm you have read a document, or reminded to, by whoever manages the round. */
function confirmNote(payload: Item['payload'], actor: string, say: Say) {
  const did = payload.change === 'confirm_reminder' ? 'note.confirmReminder' : 'note.confirmAsked';
  return { actor, did: say(did), subject: payload.title ?? say('note.aDocument'), body: undefined };
}

/**
 * What a meeting's note says under it: for papers sent, how many the
 * reader may open, as they were when sent; for a paper added, the item
 * (none for a closed session item); for a paper changed, its title.
 */
function meetingBody(payload: Item['payload'], say: Say): string | undefined {
  if (payload.change === 'papers_sent' && typeof payload.papers === 'number') {
    return say('note.meeting.papersToRead', { count: payload.papers });
  }
  return payload.change === 'paper_added' || payload.change === 'paper_changed'
    ? payload.body
    : undefined;
}

/**
 * A meeting's change, a poll, its papers sent, or a written resolution
 * opened for your seat; one closing soon, or how one ended, and a paper
 * due tomorrow, are said by Robis itself, nobody to name.
 */
function meetingNote(payload: Item['payload'], actor: string, say: Say) {
  const robis = RESOLUTION_BY_ROBIS[payload.change ?? ''];
  if (robis) return { actor: say(robis), did: '', subject: payload.title ?? null, body: undefined };
  // A presenter's paper due tomorrow: Robis says so, with the meeting and the item.
  if (payload.change === 'paper_due') {
    return {
      actor: say('note.meeting.paperDue'),
      did: '',
      subject: payload.title ?? say('note.aMeeting'),
      body: payload.body,
    };
  }
  return {
    actor,
    did: say(MEETING_DID[payload.change ?? 'changed'] ?? 'note.meeting.changed'),
    subject: payload.title ?? say('note.aMeeting'),
    body: meetingBody(payload, say),
  };
}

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
  later: 'note.due.later',
  tomorrow: 'note.due.tomorrow',
  today: 'note.due.today',
  past: 'note.due.past',
} as const satisfies Record<string, MessageKey>;

/** An issue due, said as the entry is read. */
export function dueSaying(
  dueOn: string | null | undefined,
  today: string,
  locale: Locale = 'en',
): string {
  return translate(locale, DUE_SAYING[relativeDay(dueOn, today)]);
}

/**
 * Where a message nobody has answered was written, said as the notice
 * reads: "in #design" for a room, "to Ana" for a direct conversation.
 */
function noAnswerPlace(item: Item, say: Say): { direct: boolean; place: string } {
  const direct = Boolean(item.payload.conversationId);
  return {
    direct,
    place: item.payload.title ?? say(direct ? 'note.yourConversation' : 'note.chat'),
  };
}

/** "No one has answered your message in #design yet": a reminder you asked for. */
export function noAnswerSentence(item: Item, locale: Locale = 'en'): string {
  const say = sayIn(locale);
  const { direct, place } = noAnswerPlace(item, say);
  return say(direct ? 'note.noAnswer.to' : 'note.noAnswer.in', { place });
}

/** A heads-up's state at `now` (meetingSoonState), in the reader's words. */
function meetingSoonWords(payload: Item['payload'], now: number, locale: Locale): string {
  const at = meetingSoonState(payload.startsAt ?? '', payload.endsAt, now, payload.overtaken);
  if (at.state === 'in') return translatePlural(locale, 'note.soon.in', at.minutes);
  return translate(locale, `note.soon.${at.state}`);
}

/**
 * A place came free on a shift and the reader, first in line, has it:
 * nobody to name.
 */
function signupMovedUp(
  payload: Item['payload'],
  say: Say,
): ReturnType<typeof describeNotification> {
  return {
    actor: say('note.signupMovedUp'),
    did: '',
    subject: payload.title ?? null,
    body: payload.body ? say('note.signupPlace', { shift: payload.body }) : undefined,
  };
}

/** A sign-up sheet's notice: the reminder the day before a shift, or a move up from the waitlist. */
const signupNotice = (payload: Item['payload'], say: Say) =>
  payload.change === 'tomorrow' ? signupTomorrow(payload, say) : signupMovedUp(payload, say);

/**
 * The day before a shift the reader has a place on: "Tomorrow: Sorting
 * tins at Food bank morning", then when and where, as the sheet gives them.
 */
function signupTomorrow(
  payload: Item['payload'],
  say: Say,
): ReturnType<typeof describeNotification> {
  const times =
    payload.shiftFrom && payload.shiftTo
      ? say('signups.time', {
          from: formatTimeOfDay(payload.shiftFrom),
          to: formatTimeOfDay(payload.shiftTo),
        })
      : '';
  const detail = [times, payload.place ?? ''].filter(Boolean).join(', ');
  return {
    actor: say('note.signupTomorrow'),
    did: say('note.signupTomorrowShift', { shift: payload.body || say('note.aShift') }),
    subject: payload.title ?? null,
    body: detail || undefined,
  };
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
  say: Say,
  locale: Locale,
): ReturnType<typeof describeNotification> | null {
  const { payload } = item;
  if (item.kind === 'meeting_soon') {
    return {
      actor: payload.title ?? say('note.aMeetingActor'),
      did: meetingSoonWords(payload, now, locale),
      subject: null,
      body: undefined,
    };
  }
  if (item.kind === 'no_answer') {
    const { direct, place } = noAnswerPlace(item, say);
    return {
      actor: say('note.noOne'),
      did: say(direct ? 'note.answeredTo' : 'note.answeredIn'),
      subject: place,
      body: undefined,
    };
  }
  if (item.kind === 'reminder') {
    return {
      actor: say('note.reminder'),
      did: say('note.about'),
      subject: payload.issueKey ?? payload.title ?? null,
      body: payload.issueTitle ?? payload.excerpt,
    };
  }
  if (item.kind === 'issue_target') {
    return {
      actor: say('note.pastTarget'),
      did: '',
      subject: payload.issueKey ?? null,
      body: payload.issueTitle ?? undefined,
    };
  }
  if (item.kind === 'checkin_open') {
    return {
      actor: say('note.checkinOpen'),
      did: '',
      subject: null,
      body: say('note.checkinOpenBody'),
    };
  }
  if (item.kind === 'signup_sheet') return signupNotice(payload, say);
  if (item.kind === 'decision_revisit') {
    return {
      actor: say('note.decisionRevisit'),
      did: '',
      subject: payload.title ?? payload.decisionKey ?? say('note.aDecision'),
      body: undefined,
    };
  }
  if (item.kind === 'charter' && payload.change === 'changed') {
    // Robis noticed the words change once they settled: nobody to name.
    return {
      actor: say('note.charterChanged'),
      did: '',
      subject: payload.title ?? say('note.theCharter'),
      body: say('note.charterAgain'),
    };
  }
  if (item.kind === 'issue_due') {
    return {
      actor: dueSaying(payload.dueOn, today, locale),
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
const ABOUT_ISSUE: Readonly<Record<string, MessageKey>> = {
  assignment: 'note.gaveYou',
  triage_arrival: 'note.triageArrival',
  proposal: 'note.proposes',
  review_chase: 'note.asksAbout',
  issue_unblocked: 'note.unblocked',
  issue_blocked: 'note.blocked',
  board_issue: 'note.added',
  approval_asked: 'note.asksApproval',
};

/** Kinds whose own words say what happened, rather than the issue's title. */
const SAYS_ITS_OWN: ReadonlySet<string> = new Set(['proposal', 'review_chase']);

/**
 * What a line about an issue says under its key: a proposal's own words
 * say the change, a freed issue that it can start, the others its title.
 */
function issueBody(item: Item, say: Say): string | undefined {
  const { payload } = item;
  if (SAYS_ITS_OWN.has(item.kind) && payload.body) return payload.body;
  if (item.kind === 'issue_unblocked') {
    return payload.issueTitle
      ? say('note.canStart', { title: payload.issueTitle })
      : say('note.canStartIt');
  }
  if (item.kind === 'issue_blocked') return waitsOnLine(payload, say);
  if (item.kind === 'board_issue') return onBoardLine(payload, say);
  return payload.issueTitle ?? undefined;
}

/** "Now waits on REL-2: Settle the schema", for an issue just made to wait. */
function waitsOnLine(payload: Item['payload'], say: Say): string {
  const blocker = payload.blockerKey ?? say('note.anotherIssue');
  const line = say('note.waitsOn', { blocker });
  return `${line}${payload.blockerTitle ? `: ${payload.blockerTitle}` : ''}`;
}

/** "On Web App: Fix the login loop", for an issue new on a board the reader watches. */
function onBoardLine(payload: Item['payload'], say: Say): string | undefined {
  if (!payload.title) return payload.issueTitle ?? undefined;
  const line = say('note.onBoard', { board: payload.title });
  return `${line}${payload.issueTitle ? `: ${payload.issueTitle}` : ''}`;
}

function issueLine(item: Item, actor: string, say: Say) {
  const did = ABOUT_ISSUE[item.kind];
  if (!did) return null;
  return {
    actor,
    did: say(did),
    subject: item.payload.issueKey ?? null,
    body: issueBody(item, say),
  };
}

/** Asked to answer a survey, or reminded to, by an owner or admin. */
function surveyNote(payload: Item['payload'], actor: string, say: Say) {
  const did = payload.change === 'survey_reminder' ? 'note.surveyReminder' : 'note.surveyOpen';
  return { actor, did: say(did), subject: payload.title ?? say('note.aSurvey'), body: undefined };
}

/** Someone made you the owner of a risk in the register. */
function riskNote(payload: Item['payload'], actor: string, say: Say) {
  return {
    actor,
    did: say('note.riskOwner'),
    subject: payload.title ?? payload.riskKey ?? say('note.aRisk'),
    body: undefined,
  };
}

/** Someone delegated authority to you, or to the seat you hold. */
function delegationNote(payload: Item['payload'], actor: string, say: Say) {
  return {
    actor,
    did: say('note.delegationToYou'),
    subject: payload.title ?? say('note.aDelegation'),
    body: undefined,
  };
}

/** Where a question marked as asked before was first asked, when known. */
function firstAsked(title: string | undefined, say: Say): string | undefined {
  return title ? say('note.firstAsked', { title }) : undefined;
}

export function describeNotification(
  item: Item,
  today: string = localToday(),
  now: number = Date.now(),
  locale: Locale = 'en',
): {
  actor: string;
  did: string;
  subject: string | null;
  body: string | undefined;
} {
  const say = sayIn(locale);
  const own = robisSays(item, today, now, say, locale);
  if (own) return own;
  const actor = item.actorName ?? say('note.someone');
  const { payload } = item;
  const aboutIssue = issueLine(item, actor, say);
  if (aboutIssue) return aboutIssue;
  switch (item.kind) {
    case 'issue_comment':
      return {
        actor,
        did: say('note.commentedOn'),
        subject: payload.issueKey ?? null,
        body: payload.excerpt,
      };
    case 'document_comment':
      return {
        actor,
        did: say('note.commentedOn'),
        subject: payload.title ?? say('note.aDocument'),
        body: payload.excerpt,
      };
    case 'meeting':
      return meetingNote(payload, actor, say);
    case 'space_reply':
      return {
        actor,
        did: say('note.repliedIn'),
        subject: payload.title ?? say('note.aThread'),
        body: payload.excerpt,
      };
    case 'triage_outcome':
      return { actor, ...triageOutcome(payload, say) };
    case 'update_draft':
      return {
        actor,
        did: say('note.draftedUpdate'),
        subject: payload.title ?? say('note.aBoard'),
        body: payload.body,
      };
    case 'ask':
      return {
        actor,
        did: say('note.askedIn'),
        subject: payload.title ?? say('note.chat'),
        body: payload.excerpt,
      };
    case 'story_reply':
      // The words are kept with the story, which shows them while it lasts.
      return { actor, did: say('note.storyReply'), subject: '', body: undefined };
    case 'direct_message':
      // Who, never what: the words stay in the conversation.
      return { actor, did: say('note.sentMessage'), subject: '', body: undefined };
    case 'space_duplicate':
      return {
        actor,
        did: say('note.askedBefore'),
        subject: payload.title ?? say('note.yourQuestion'),
        body: firstAsked(payload.body, say),
      };
    case 'decision_replaced':
      return {
        actor,
        did: say(
          payload.change === 'reversed' ? 'note.decisionReversed' : 'note.decisionSuperseded',
        ),
        subject: payload.title ?? payload.decisionKey ?? say('note.aDecision'),
        body: undefined,
      };
    case 'document_confirm':
      return confirmNote(payload, actor, say);
    case 'risk':
      return riskNote(payload, actor, say);
    case 'survey':
      return surveyNote(payload, actor, say);
    case 'delegation':
      return delegationNote(payload, actor, say);
    case 'charter':
      return {
        actor,
        did: say('note.charterChosen'),
        subject: payload.title ?? say('note.theCharter'),
        body: undefined,
      };
    case 'reimbursement':
      return { actor, ...reimbursementNote(payload, say) };
    case 'space_answer':
      return {
        actor,
        did: say('note.markedAnswer'),
        subject: payload.title ?? say('note.aQuestion'),
        body: undefined,
      };
    default:
      return {
        actor,
        did: say('note.mentionedYou'),
        // A mention on the feed names its place ("a post"); one on an issue, the issue.
        subject: payload.issueKey ?? payload.title ?? null,
        body: payload.excerpt,
      };
  }
}

/**
 * How an entry's subject is set: an issue key as code (mono, as keys are
 * everywhere), a chat room ("#general") as words linked to the room, and
 * anything else ("a comment on a post", a document's title) as plain words
 * in the body face. Mono is kept for keys and code, so a room or a place
 * never reads as one.
 */
export function subjectFace(
  item: Pick<Item, 'workspaceId' | 'payload'>,
  subject: string | null,
): 'issue' | 'room' | 'words' {
  if (subject && subject === item.payload.issueKey) return 'issue';
  if (subject?.startsWith('#') && item.payload.channelId && item.workspaceId) return 'room';
  return 'words';
}

const REIMBURSEMENT_DID: Record<string, MessageKey> = {
  approved: 'note.reimbursement.approved',
  to_pay: 'note.reimbursement.toPay',
  sent_back: 'note.reimbursement.sentBack',
  paid: 'note.reimbursement.paid',
};

/** A sent-back request's reason, or the seat an approved one is paid as. */
function bodyOf(payload: Item['payload'], say: Say) {
  if (payload.change === 'sent_back') return payload.body;
  if (payload.change === 'to_pay' && payload.body) {
    return say('note.reimbursement.paySeat', { seat: payload.body });
  }
  return undefined;
}

/**
 * A reimbursement request: waiting for the reader as a seat (the body
 * names it), the payer told an approved one is theirs to pay, or the
 * requester told it was approved, sent back with a reason, or recorded
 * paid. Its purpose is the subject.
 */
function reimbursementNote(payload: Item['payload'], say: Say) {
  const subject = payload.title ?? say('note.aReimbursement');
  const did = REIMBURSEMENT_DID[payload.change ?? ''];
  if (did) {
    return {
      did: say(did),
      subject,
      body: bodyOf(payload, say),
    };
  }
  return {
    did: say('note.reimbursement.waiting'),
    subject,
    body: payload.body ? say('note.reimbursement.asSeat', { seat: payload.body }) : undefined,
  };
}

/** What triage decided about an issue the reader filed, and what to say under it. */
function triageOutcome(payload: Item['payload'], say: Say) {
  const subject = payload.issueKey ?? null;
  if (payload.change === 'accepted') {
    return { did: say('note.accepted'), subject, body: payload.issueTitle ?? undefined };
  }
  if (payload.change === 'duplicate') {
    return {
      did: say('note.markedCopy'),
      subject,
      body: payload.excerpt
        ? say('note.copyOf', { excerpt: payload.excerpt })
        : (payload.issueTitle ?? undefined),
    };
  }
  return {
    did: say('note.declined'),
    subject,
    body: payload.body ?? payload.issueTitle ?? undefined,
  };
}

/**
 * A record with a page of its own: a decision to look at again (or one
 * replaced, or made from a written resolution), a risk, a survey, a delegation, a reimbursement request, a
 * sign-up sheet, or a written resolution.
 */
function recordPlace(ws: string, payload: Item['payload']): string | null {
  if (payload.decisionId) return `${ws}/decisions/${payload.decisionId}`;
  if (payload.riskId) return `${ws}/risks/${payload.riskId}`;
  if (payload.surveyId) return `${ws}/surveys/${payload.surveyId}`;
  if (payload.delegationId) return `${ws}/seats/delegations#delegation-${payload.delegationId}`;
  if (payload.reimbursementId) return `${ws}/seats/reimbursements/${payload.reimbursementId}`;
  if (payload.sheetId) return `${ws}/seats/signups#sheet-${payload.sheetId}`;
  if (payload.resolutionId) return `${ws}/seats/resolutions#resolution-${payload.resolutionId}`;
  return null;
}

/** An issue, at a comment on it when the entry is about one. */
function issuePlace(ws: string, payload: Item['payload']): string | null {
  if (!payload.issueId) return null;
  const comment = payload.commentId ? `#comment-${payload.commentId}` : '';
  return `${ws}/issues/${payload.issueId}${comment}`;
}

/** A document, at a comment on it when the entry is about one. */
function documentPlace(ws: string, payload: Item['payload']): string | null {
  if (!payload.documentId) return null;
  const comment = payload.commentId ? `#doc-comment-${payload.commentId}` : '';
  return `${ws}/documents/${payload.documentId}${comment}`;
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

/**
 * A poll asking when the reader is free, or a meeting changed or about to
 * start: the meetings page, at that poll or meeting.
 */
function meetingsPlace(ws: string, payload: Item['payload']): string | null {
  if (payload.pollId) return `${ws}/meetings#time-poll-${encodeURIComponent(payload.pollId)}`;
  return payload.meetingId
    ? `${ws}/meetings#meeting-${encodeURIComponent(payload.meetingId)}`
    : null;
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
    // A check in round, open now: the page where it is answered.
    item.kind === 'checkin_open' ? `${ws}/checkins` : null,
    recordPlace(ws, payload),
    issuePlace(ws, payload),
    documentPlace(ws, payload),
    payload.channelId && payload.messageId
      ? messageHref(workspaceId, payload.channelId, payload.messageId)
      : null,
    threadPlace(ws, payload),
    // A mention in a post, or in a comment on one: the feed, at the post.
    payload.postId ? `${ws}/feed#post-${payload.postId}` : null,
    payload.releaseId ? `${ws}/releases` : null,
    meetingsPlace(ws, payload),
    payload.cycleId && payload.projectId
      ? boardHref(workspaceId, payload.projectId, { filter: { cycleId: payload.cycleId } })
      : null,
  ];
  return places.find((place) => place !== null) ?? ws;
}
