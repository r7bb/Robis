/**
 * The Priority inbox: what needs this person, most pressing first, each
 * entry with the reason it is here in a few words ("Due today", "Mentioned
 * you"). Quieter news (comments on issues you watch or filed, replies,
 * suggestions) has no reason and stays in Other. No React, so it is tested
 * alone; the bell reads it.
 */

import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate, translatePlural } from './i18n/translate.ts';
import { relativeDay } from './notification-text.ts';

/** Why an entry is in Priority, most pressing first: the order ranks them. */
export const PRIORITY_REASONS = [
  // A meeting of yours about to start, or under way: minutes, not days.
  'starting',
  'overdue',
  'due_today',
  'blocking',
  'mentioned',
  'asked',
  'reminder',
  'your_call',
  'assigned',
  'ready',
  'invited',
  'meeting',
  'due_tomorrow',
  'due_soon',
] as const;
export type PriorityReason = (typeof PRIORITY_REASONS)[number];

/**
 * The kinds that can ask something of you. Any kind not named here is
 * Other, so a new kind never jumps the queue.
 */
export const PRIORITY_KINDS: ReadonlySet<string> = new Set([
  'mention',
  'assignment',
  'invitation',
  'meeting',
  // A meeting of yours starting in ten minutes, until it ends.
  'meeting_soon',
  'reminder',
  'cycle_ending',
  'release_due',
  'issue_due',
  // An open issue of yours past the time its priority allows.
  'issue_target',
  // A question or a request asked of you in chat.
  'ask',
  'triage_arrival',
  // A change an agent proposed, waiting for your yes.
  'proposal',
  // A board's weekly update, drafted for you to post.
  'update_draft',
  // Work moved to Done on a board that asks for approval, waiting for yours.
  'approval_asked',
  // An issue of yours that waited on others and can start now.
  'issue_unblocked',
  // A message of yours nobody has answered, as you asked to hear.
  'no_answer',
  // A decision you own, on the day you set to look at it again.
  'decision_revisit',
  // A reimbursement request waiting for your seat to decide it.
  'reimbursement',
]);

/** How loud a reason is: now (red for overdue), today, or in good time. */
export type PriorityTone = 'overdue' | 'now' | 'calm';

export type PriorityWhy = {
  reason: PriorityReason;
  /** The short line under which it shows: "Due today", "Mentioned you, urgent". */
  label: string;
  tone: PriorityTone;
};

/** Where an entry's issue stands now, as the list reports it; none when it names no issue. */
type IssueStanding = {
  open: boolean;
  /** Open issues waiting on it; counted only when it is given to you. */
  blocking: number;
  priority: string;
} | null;

export type Rankable = {
  id: string;
  kind: string;
  readAt: unknown;
  createdAt: string;
  snoozedUntil?: string | null;
  payload: {
    dueOn?: string | null;
    endsOn?: string;
    change?: string | null;
    /** A meeting heads-up's occurrence, as ISO instants. */
    startsAt?: string;
    endsAt?: string;
    /** Set on a heads-up once its meeting is called off or moved. */
    overtaken?: string;
  };
  issue?: IssueStanding;
};

/** Entries about one issue that say nothing once it is done or called off. */
const SETTLED_WITH_ISSUE: ReadonlySet<string> = new Set([
  'assignment',
  'issue_due',
  'issue_target',
  'triage_arrival',
  'reminder',
  'issue_unblocked',
]);

/**
 * Entries about your own work, where others waiting on the issue counts: a
 * mention of it says only that you were named.
 */
const HOLDS_UP_KINDS: ReadonlySet<string> = new Set([
  'assignment',
  'issue_due',
  'issue_target',
  'reminder',
  'issue_unblocked',
]);

/** Open issues waiting on the one this entry is about, where that is your work. */
function heldUp(item: Rankable): number {
  const issue = item.issue;
  return issue?.open && HOLDS_UP_KINDS.has(item.kind) ? issue.blocking : 0;
}

const ISSUE_DUE_SAYS = {
  past: ['overdue', 'why.overdue'],
  today: ['due_today', 'why.dueToday'],
  tomorrow: ['due_tomorrow', 'why.dueTomorrow'],
  later: ['due_soon', 'why.dueSoon'],
} as const satisfies Record<string, readonly [PriorityReason, MessageKey]>;

const RELEASE_DUE_SAYS = {
  past: ['overdue', 'why.releaseOverdue'],
  today: ['due_today', 'why.releaseDueToday'],
  tomorrow: ['due_tomorrow', 'why.releaseDueTomorrow'],
  later: ['due_soon', 'why.releaseDueSoon'],
} as const satisfies Record<string, readonly [PriorityReason, MessageKey]>;

const CYCLE_ENDS_SAYS = {
  today: ['due_today', 'why.cycleToday'],
  tomorrow: ['due_tomorrow', 'why.cycleTomorrow'],
  later: ['due_soon', 'why.cycleSoon'],
} as const satisfies Record<string, readonly [PriorityReason, MessageKey]>;

/** An ask with a day: loud once that day has come, otherwise asked of you. */
const ASK_DUE_SAYS = {
  past: ['overdue', 'why.askOverdue'],
  today: ['due_today', 'why.askDueToday'],
} as const satisfies Record<string, readonly [PriorityReason, MessageKey]>;

const MEETING_SAYS: Record<string, MessageKey> = {
  moved: 'why.meetingMoved',
  canceled: 'why.meetingCanceled',
};

/** The reasons that need someone today, worded loud. */
const NOW: ReadonlySet<PriorityReason> = new Set(['starting', 'due_today', 'blocking']);

/**
 * A meeting heads-up: starting soon until it starts, on now while it runs,
 * and news in Other once it has ended, was called off or moved (or names no time).
 */
function meetingSoonReason(
  payload: Rankable['payload'],
  now: number,
): readonly [PriorityReason, MessageKey] | null {
  // Called off or moved since: nobody should head there now.
  if (payload.overtaken) return null;
  const start = Date.parse(payload.startsAt ?? '');
  if (Number.isNaN(start)) return null;
  const end = Date.parse(payload.endsAt ?? '');
  if (!Number.isNaN(end) && now >= end) return null;
  return ['starting', now < start ? 'why.startingSoon' : 'why.onNow'];
}

const toneOf = (reason: PriorityReason): PriorityTone => {
  if (reason === 'overdue') return 'overdue';
  return NOW.has(reason) ? 'now' : 'calm';
};

/** The kind's own reason, before what its issue adds; null when it has none now. */
function baseReason(
  item: Rankable,
  today: string,
  now: number,
): readonly [PriorityReason, MessageKey] | null {
  switch (item.kind) {
    case 'meeting_soon':
      return meetingSoonReason(item.payload, now);
    case 'issue_target':
      return ['overdue', 'why.pastTarget'];
    case 'issue_due':
      return ISSUE_DUE_SAYS[relativeDay(item.payload.dueOn, today)];
    case 'release_due':
      return RELEASE_DUE_SAYS[relativeDay(item.payload.dueOn, today)];
    case 'cycle_ending': {
      // A cycle already over asks nothing more of you: it is news, in Other.
      const when = relativeDay(item.payload.endsOn, today);
      return when === 'past' ? null : CYCLE_ENDS_SAYS[when];
    }
    case 'mention':
      return ['mentioned', 'why.mentioned'];
    case 'ask': {
      const when = item.payload.dueOn ? relativeDay(item.payload.dueOn, today) : 'later';
      return when === 'past' || when === 'today' ? ASK_DUE_SAYS[when] : ['asked', 'why.asked'];
    }
    case 'assignment':
      return ['assigned', 'why.assigned'];
    case 'issue_unblocked':
      return ['ready', 'why.ready'];
    case 'triage_arrival':
      // Your week on a board's triage rota: the issue waits for you to decide.
      return ['your_call', 'why.yourCall'];
    case 'proposal':
      // An agent's change waits for you to approve or decline it.
      return ['your_call', 'why.yourYes'];
    case 'update_draft':
      // Nothing is posted until you post it.
      return ['your_call', 'why.toPost'];
    case 'approval_asked':
      // It does not count as done until you approve it or send it back.
      return ['your_call', 'why.toApprove'];
    case 'reimbursement':
      // Waiting for your seat to approve or send back; anything else is news, in Other.
      return item.payload.change === 'waiting' ? ['your_call', 'why.toApprove'] : null;
    case 'decision_revisit':
      // Yours to keep, change or replace.
      return ['your_call', 'why.toRevisit'];
    case 'invitation':
      return ['invited', 'why.invited'];
    case 'meeting':
      return ['meeting', MEETING_SAYS[item.payload.change ?? ''] ?? 'why.meetingChanged'];
    case 'reminder':
    case 'no_answer':
      return ['reminder', 'why.reminder'];
    default:
      return null;
  }
}

/** Urgent or high issues say so; others say nothing. */
const PRIORITY_WORDS: Record<string, MessageKey> = {
  URGENT: 'why.urgent',
  HIGH: 'why.highPriority',
};

/**
 * Why `item` is in Priority on `today` (YYYY-MM-DD, the reader's own day)
 * at `now`, or null when it is not: a quieter kind, a cycle already over,
 * a meeting already ended, or an issue of yours that is done or called
 * off since. Worded in `locale`.
 */
export function whyPriority(
  item: Rankable,
  today: string,
  now: number = Date.now(),
  locale: Locale = 'en',
): PriorityWhy | null {
  if (!PRIORITY_KINDS.has(item.kind)) return null;
  const issue = item.issue ?? null;
  if (issue && !issue.open && SETTLED_WITH_ISSUE.has(item.kind)) return null;
  const base = baseReason(item, today, now);
  if (!base) return null;
  const [own, ownKey] = base;
  const ownLabel = translate(locale, ownKey);
  const blocking = heldUp(item);
  // Others waiting on your issue outrank anything calmer the entry says.
  const holdsUp = blocking > 0 && rankOf('blocking') < rankOf(own);
  const reason = holdsUp ? 'blocking' : own;
  const words = [holdsUp ? translatePlural(locale, 'why.holdingUp', blocking) : ownLabel];
  if (holdsUp) words.push(ownLabel.toLocaleLowerCase(locale));
  else if (blocking > 0) {
    words.push(translatePlural(locale, 'why.holdingUp', blocking).toLocaleLowerCase(locale));
  }
  const said = issue ? PRIORITY_WORDS[issue.priority] : undefined;
  if (said) words.push(translate(locale, said));
  return { reason, label: words.join(', '), tone: toneOf(reason) };
}

const rankOf = (reason: PriorityReason) => PRIORITY_REASONS.indexOf(reason);

/** An issue's priority as a number, higher first; none for no issue. */
const WEIGHT: Record<string, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

/** When an entry was last put before you: made, or back from a snooze. */
function shownAt(item: Rankable): number {
  const made = Date.parse(item.createdAt) || 0;
  const back = item.snoozedUntil ? Date.parse(item.snoozedUntil) || 0 : 0;
  return Math.max(made, back);
}

type Ranked<T> = { item: T; rank: number; blocking: number; weight: number; at: number };

function compare<T extends Rankable>(a: Ranked<T>, b: Ranked<T>): number {
  return (
    a.rank - b.rank ||
    b.blocking - a.blocking ||
    b.weight - a.weight ||
    Number(Boolean(a.item.readAt)) - Number(Boolean(b.item.readAt)) ||
    b.at - a.at ||
    a.item.id.localeCompare(b.item.id)
  );
}

/**
 * The Priority entries, most pressing first: by reason (a meeting
 * starting, overdue, due today, holding others up, mentioned, ...), then,
 * for the same reason, more
 * issues held up, then the issue's own priority, then unread before read,
 * then newest, and last by id so the order never wobbles. Entries with no
 * reason are left out.
 */
export function rankPriority<T extends Rankable>(
  items: readonly T[],
  today: string,
  now: number = Date.now(),
): T[] {
  const ranked: Ranked<T>[] = [];
  for (const item of items) {
    const why = whyPriority(item, today, now);
    if (!why) continue;
    ranked.push({
      item,
      rank: rankOf(why.reason),
      blocking: heldUp(item),
      weight: WEIGHT[item.issue?.priority ?? ''] ?? 0,
      at: shownAt(item),
    });
  }
  return ranked.sort(compare).map(({ item }) => item);
}

/**
 * The morning's glance above the list: meetings on now or about to start,
 * then how many are overdue, due today and holding others up
 * ("1 meeting starting soon, 1 overdue"); null when none are.
 */
export function priorityGlance(
  items: readonly Rankable[],
  today: string,
  now: number = Date.now(),
  locale: Locale = 'en',
): string | null {
  const counts = glanceCounts(items, today, now);
  const parts = [
    counts.on > 0 ? translatePlural(locale, 'inbox.glance.on', counts.on) : null,
    counts.soon > 0 ? translatePlural(locale, 'inbox.glance.soon', counts.soon) : null,
    counts.overdue > 0 ? translatePlural(locale, 'inbox.glance.overdue', counts.overdue) : null,
    counts.due_today > 0
      ? translatePlural(locale, 'inbox.glance.dueToday', counts.due_today)
      : null,
    counts.blocking > 0 ? translatePlural(locale, 'inbox.glance.blocking', counts.blocking) : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(', ') : null;
}

/** How many entries say each pressing thing, a meeting split into on now and soon. */
function glanceCounts(items: readonly Rankable[], today: string, now: number) {
  const counts = { on: 0, soon: 0, overdue: 0, due_today: 0, blocking: 0 };
  for (const item of items) {
    // English on purpose: the label is compared, not shown.
    const why = whyPriority(item, today, now, 'en');
    if (!why) continue;
    if (why.reason === 'starting') counts[why.label === 'On now' ? 'on' : 'soon']++;
    else if (why.reason in counts) counts[why.reason as keyof typeof counts]++;
  }
  return counts;
}
