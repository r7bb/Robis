import type { Locale } from './locales.ts';
import { MOTION_INTEREST_NOTE_MAX } from './motions.ts';

/**
 * Written resolutions (organization mode): a board decides a matter
 * without meeting. Kept here, without a database or React, so the API,
 * the web app and the tests agree on the rules.
 *
 * The rules, kept simple on purpose and written down here:
 * - The voting seats are fixed when it opens: every voting seat held by a
 *   person at that moment. Each answers once per seat (Agree, Disagree or
 *   Abstain) and may change its answer while it is open. Whoever holds
 *   the seat now answers for it, so a seat that changes hands passes to
 *   its new holder.
 * - A seat may declare an interest instead, with a short note if wanted.
 *   It is kept for good, and the seat no longer answers: declaring clears
 *   an answer it gave. The interest is its declarer's own: when the seat
 *   changes hands, the new holder answers afresh.
 * - `unanimous`: every seat that has not declared an interest agrees. An
 *   Abstain is not agreement, so it fails a unanimous resolution as a
 *   Disagree does. A declared seat is left out of "every", as a motion's
 *   count leaves out the seats that declared. With every seat declared,
 *   nobody is left to agree, and it fails.
 * - `majority`: more than half of all the voting seats fixed when it
 *   opened agree, counted of all those seats and not only of those who
 *   answered. A declared seat still counts among them, and cannot agree.
 * - It closes as soon as the outcome is settled either way, or at its
 *   closing time. Not passed by then, it lapses.
 */

export const RESOLUTION_RULES = ['unanimous', 'majority'] as const;
export type ResolutionRule = (typeof RESOLUTION_RULES)[number];

export const RESOLUTION_ANSWERS = ['agree', 'disagree', 'abstain'] as const;
export type ResolutionAnswer = (typeof RESOLUTION_ANSWERS)[number];

export const RESOLUTION_STATES = ['open', 'passed', 'failed', 'withdrawn', 'lapsed'] as const;
export type ResolutionState = (typeof RESOLUTION_STATES)[number];

/** The longest a resolution's words may be: a decision's statement holds them whole. */
export const RESOLUTION_TEXT_MAX = 2000;
/** The longest note beside it. */
export const RESOLUTION_NOTE_MAX = 1000;
/** The longest note a seat gives when it declares an interest, as on a motion. */
export const RESOLUTION_INTEREST_NOTE_MAX = MOTION_INTEREST_NOTE_MAX;
/** The most resolutions the list shows: every open one first, then the latest closed. */
export const RESOLUTIONS_LISTED = 50;
/** Proposals, answers and withdrawals one person makes in a minute. */
export const RESOLUTION_WRITES_PER_MINUTE = 60;
/** The most resolutions Your day lists as waiting on you. */
export const MY_RESOLUTIONS_SHOWN = 10;
/** Reads of that list one person makes in a minute, across every workspace. */
export const MY_RESOLUTION_READS_PER_MINUTE = 30;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** It stays open at least an hour, so the seats have time to read it. */
export const RESOLUTION_OPEN_MIN_MS = HOUR_MS;
/** And at most thirty days. */
export const RESOLUTION_OPEN_MAX_DAYS = 30;
export const RESOLUTION_OPEN_MAX_MS = RESOLUTION_OPEN_MAX_DAYS * DAY_MS;
/** The form's closing time unless changed: a week on. */
export const RESOLUTION_OPEN_DEFAULT_DAYS = 7;
/** Slack for the time a form takes to arrive, so "an hour from now" is never refused. */
const CLOSING_GRACE_MS = 60_000;

/** Whether a closing time is between an hour and thirty days after `now`. */
export function closingInRange(closesAt: Date, now: Date): boolean {
  const ahead = closesAt.getTime() - now.getTime();
  return ahead >= RESOLUTION_OPEN_MIN_MS - CLOSING_GRACE_MS && ahead <= RESOLUTION_OPEN_MAX_MS;
}

/** How long before its closing time a seat that has not answered is reminded: a day. */
export const RESOLUTION_REMIND_BEFORE_MS = DAY_MS;

/**
 * Whether a resolution's seats are reminded at `now`: within a day of its
 * closing time and not past it. One opened a day or less before it
 * closes is never reminded, as its opening notice came only just before.
 */
export function remindsBeforeClosing(
  resolution: { createdAt: Date; closesAt: Date },
  now: Date,
): boolean {
  const closes = resolution.closesAt.getTime();
  const left = closes - now.getTime();
  return (
    closes - resolution.createdAt.getTime() > RESOLUTION_REMIND_BEFORE_MS &&
    left > 0 &&
    left <= RESOLUTION_REMIND_BEFORE_MS
  );
}

/** The key that makes the reminder before closing once per resolution for each person. */
export function resolutionClosingKey(resolutionId: string): string {
  return `resolution:${resolutionId}:resolution_closing`;
}

/** The words a notice names a resolution by: its opening, enough to find it. */
const RESOLUTION_EXCERPT_LENGTH = 120;
export const resolutionExcerpt = (text: string) => text.slice(0, RESOLUTION_EXCERPT_LENGTH);

/** One seat fixed on a resolution, as far as its outcome goes. */
export type ResolutionSeatAnswer = { answer: ResolutionAnswer | null; declared: boolean };

export type ResolutionCounts = {
  /** The voting seats fixed when it opened. */
  seats: number;
  agree: number;
  disagree: number;
  abstain: number;
  declared: number;
  /** Seats that have neither answered nor declared. */
  waiting: number;
  /** Agrees it needs to pass. */
  needed: number;
};

export type ResolutionOutcome = 'open' | 'passed' | 'failed';

export function resolutionCounts(
  rule: ResolutionRule,
  seats: readonly ResolutionSeatAnswer[],
): ResolutionCounts {
  const counted = (answer: ResolutionAnswer) =>
    seats.filter((seat) => !seat.declared && seat.answer === answer).length;
  const declared = seats.filter((seat) => seat.declared).length;
  const agree = counted('agree');
  const disagree = counted('disagree');
  const abstain = counted('abstain');
  const needed = rule === 'unanimous' ? seats.length - declared : Math.floor(seats.length / 2) + 1;
  return {
    seats: seats.length,
    agree,
    disagree,
    abstain,
    declared,
    waiting: seats.length - declared - agree - disagree - abstain,
    needed,
  };
}

/** Whether the outcome is settled yet, from the answers given so far. */
function outcomeOf(rule: ResolutionRule, c: ResolutionCounts): ResolutionOutcome {
  if (rule === 'unanimous') {
    if (c.needed === 0 || c.disagree > 0 || c.abstain > 0) return 'failed';
    return c.agree === c.needed ? 'passed' : 'open';
  }
  if (c.agree >= c.needed) return 'passed';
  // Too few seats left that could still agree.
  return c.agree + c.waiting < c.needed ? 'failed' : 'open';
}

/** The outcome so far, with the counts it was read from. */
export function resolutionOutcome(
  rule: ResolutionRule,
  seats: readonly ResolutionSeatAnswer[],
): { outcome: ResolutionOutcome; counts: ResolutionCounts } {
  const counts = resolutionCounts(rule, seats);
  return { outcome: outcomeOf(rule, counts), counts };
}

/** The state a resolution settles in at its closing time: still open by then, it lapses. */
export function resolutionStateAtClose(
  rule: ResolutionRule,
  seats: readonly ResolutionSeatAnswer[],
): Exclude<ResolutionState, 'open' | 'withdrawn'> {
  const { outcome } = resolutionOutcome(rule, seats);
  return outcome === 'open' ? 'lapsed' : outcome;
}

export function resolutionClosed(state: ResolutionState): boolean {
  return state !== 'open';
}

const RULE_WORDS: Record<Locale, Record<ResolutionRule, string>> = {
  en: { unanimous: 'unanimously', majority: 'by a majority of the voting seats' },
  es: { unanimous: 'por unanimidad', majority: 'por mayoría de los puestos con voto' },
};

/**
 * The line a decision made from a passed resolution carries as its
 * reasons: how it passed and the count. Part of the decision's signed words.
 */
export function resolutionResultLine(
  rule: ResolutionRule,
  counts: ResolutionCounts,
  locale: Locale,
): string {
  const how = RULE_WORDS[locale][rule];
  const { agree, disagree, abstain, declared, seats } = counts;
  if (locale === 'es') {
    const head = `Resolución escrita aprobada ${how}, sin reunión`;
    const tail = declared > 0 ? `, ${declared} con interés declarado` : '';
    return `${head}: ${agree} a favor, ${disagree} en contra, ${abstain} abstenciones de ${seats} puestos${tail}.`;
  }
  const head = `Written resolution passed ${how}, without a meeting`;
  const tail = declared > 0 ? `, ${declared} declaring an interest` : '';
  return `${head}: ${agree} agree, ${disagree} disagree, ${abstain} abstaining of ${seats} seats${tail}.`;
}
