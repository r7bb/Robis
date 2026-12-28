import { shiftDay } from './auto-cycles.ts';
import { canonicalZone, instantOf } from './calendar.ts';
import { dayIn } from './meeting-soon.ts';
import { can, type Role } from './rbac.ts';

/**
 * Team check ins (Milestone D): every few weeks a round opens, and each
 * member says what they did, what got in their way, and for each teammate
 * whether they did what they agreed. Each person later sees their own
 * ratings only as counts, with the notes, never who gave which.
 *
 * The schedule is worked out here, apart from the database, so it is
 * tested with a frozen clock; the worker's job and the settings both call
 * it. Days are calendar days (`2026-12-28`) on the workspace's chosen
 * clock, as cycles keep them.
 */

/** How many weeks apart rounds open. */
export const CHECKIN_EVERY_WEEKS_MIN = 1;
export const CHECKIN_EVERY_WEEKS_MAX = 12;
export const CHECKIN_EVERY_WEEKS_DEFAULT = 4;

/** The day a round opens on: 0 Sunday to 6 Saturday, as scheduled rules count them. */
export const CHECKIN_WEEKDAY_DEFAULT = 1;

/** Days a round stays open, the opening day included. */
export const CHECKIN_OPEN_DAYS = 5;

/** The hour, on the workspace's clock, a round opens on its first day. */
export const CHECKIN_OPENS_AT_HOUR = 9;

/**
 * Fewer ratings than this and a person is told only that their teammates
 * answered: with one or two, the counts would say who gave which.
 */
export const CHECKIN_MIN_RATERS = 3;

/** Did they do what they agreed? */
export const CHECKIN_ANSWERS = ['yes', 'partly', 'no'] as const;
export type CheckinAnswer = (typeof CHECKIN_ANSWERS)[number];

/** The longest answers, in characters. */
export const CHECKIN_DID_MAX = 4000;
export const CHECKIN_BLOCKED_MAX = 2000;
export const CHECKIN_NOTE_MAX = 500;
/** The most teammates one answer rates: a team, not a company. */
export const CHECKIN_RATINGS_MAX = 200;

/** Answers one person may send in a minute: autosave is on the device, so few reach here. */
export const CHECKIN_ANSWERS_PER_MINUTE = 20;

/** A workspace's check in schedule, while check ins are on. */
export type CheckinSchedule = {
  everyWeeks: number;
  /** 0 Sunday to 6 Saturday. */
  weekday: number;
  timeZone: string;
  /** The day they were turned on or last changed: the first round opens on or after it. */
  since: string;
};

const DAY_MS = 86_400_000;
const DAYS_IN_WEEK = 7;

/** The day of the week a calendar day falls on, 0 Sunday to 6 Saturday. */
export function weekdayOfDay(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** Whole days from one calendar day to another; negative when `to` is earlier. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** The first day on or after `since` that falls on `weekday`. */
export function firstOpeningDay(since: string, weekday: number): string {
  const ahead = (((weekday - weekdayOfDay(since)) % DAYS_IN_WEEK) + DAYS_IN_WEEK) % DAYS_IN_WEEK;
  return shiftDay(since, ahead);
}

/** The day the schedule's `index`th round opens, the first being 0. */
export function roundOpeningDay(schedule: CheckinSchedule, index: number): string {
  const first = firstOpeningDay(schedule.since, schedule.weekday);
  return shiftDay(first, index * schedule.everyWeeks * DAYS_IN_WEEK);
}

/** A zone fit to read days on: the one given if it is a named zone, else UTC. */
function zoneOf(zone: string): string {
  return canonicalZone(zone) ?? 'UTC';
}

/**
 * When a round opening on `opensOn` opens and closes: at nine in the
 * morning on that day, and at the end of its fifth day, both on the
 * workspace's clock.
 */
export function roundWindow(opensOn: string, timeZone: string): { opensAt: Date; closesAt: Date } {
  const zone = zoneOf(timeZone);
  const wall = (day: string, hour: number) => {
    const [year, month, date] = day.split('-').map(Number) as [number, number, number];
    return { year, month, day: date, hour, minute: 0 };
  };
  return {
    opensAt: instantOf(wall(opensOn, CHECKIN_OPENS_AT_HOUR), zone),
    closesAt: instantOf(wall(shiftDay(opensOn, CHECKIN_OPEN_DAYS), 0), zone),
  };
}

export type DueRound = { opensOn: string; opensAt: Date; closesAt: Date };

/**
 * The round that should be open at `now`, if any: the latest one to open
 * by today on the workspace's clock, while its window lasts. Rounds are
 * weeks apart and open for five days, so at most one is ever due.
 */
export function dueRound(schedule: CheckinSchedule, now: Date): DueRound | null {
  const today = dayIn(now, zoneOf(schedule.timeZone));
  const first = firstOpeningDay(schedule.since, schedule.weekday);
  const since = daysBetween(first, today);
  if (since < 0) return null;
  const index = Math.floor(since / (schedule.everyWeeks * DAYS_IN_WEEK));
  const opensOn = roundOpeningDay(schedule, index);
  const { opensAt, closesAt } = roundWindow(opensOn, schedule.timeZone);
  if (now < opensAt || now >= closesAt) return null;
  return { opensOn, opensAt, closesAt };
}

/** The day the next round opens: today's, if it opens later today. */
export function nextOpeningDay(schedule: CheckinSchedule, now: Date): string {
  const today = dayIn(now, zoneOf(schedule.timeZone));
  const first = firstOpeningDay(schedule.since, schedule.weekday);
  const period = schedule.everyWeeks * DAYS_IN_WEEK;
  // The latest round to open by today, or the first; one more at most is needed.
  let index = Math.max(0, Math.floor(daysBetween(first, today) / period));
  let day = roundOpeningDay(schedule, index);
  while (roundWindow(day, schedule.timeZone).opensAt <= now) {
    index += 1;
    day = roundOpeningDay(schedule, index);
  }
  return day;
}

/**
 * Whether a round takes answers at `now`: opened, not yet at its end, and
 * not closed early (check ins turned off while it was open).
 */
export function isRoundOpen(
  round: { opensAt: Date; closesAt: Date; closedAt: Date | null },
  now: Date,
): boolean {
  return round.closedAt === null && round.opensAt <= now && now < round.closesAt;
}

/** Whether a round is over, so its results may be shown. */
export function isRoundOver(round: { closesAt: Date; closedAt: Date | null }, now: Date): boolean {
  return round.closedAt !== null || now >= round.closesAt;
}

/** Who answers check ins: members, never guests (and never agents: see `AGENT_WITHHELD`). */
export function mayAnswerCheckin(role: Role): boolean {
  return can(role, 'checkin:answer');
}

export type CheckinCounts = Record<CheckinAnswer, number>;

/** One note a teammate wrote about you, with the answer it came with and never who wrote it. */
export type CheckinNote = { answer: CheckinAnswer; note: string };

/**
 * What one person sees of the ratings about them in one round: nothing
 * when nobody rated them, only that teammates answered when fewer than
 * three did, and from three the counts and the notes.
 */
export type CheckinResult =
  | { state: 'none' }
  | { state: 'few' }
  | { state: 'shown'; counts: CheckinCounts; notes: CheckinNote[] };

const answerOrder = (answer: CheckinAnswer) => CHECKIN_ANSWERS.indexOf(answer);

/**
 * The ratings about one person in one round, as they may see them. Notes
 * are put in order by answer and then by their words, never in the order
 * they were written, which could say who wrote them.
 */
export function resultOf(
  ratings: readonly { answer: CheckinAnswer; note: string | null }[],
): CheckinResult {
  if (ratings.length === 0) return { state: 'none' };
  if (ratings.length < CHECKIN_MIN_RATERS) return { state: 'few' };
  const counts: CheckinCounts = { yes: 0, partly: 0, no: 0 };
  for (const { answer } of ratings) counts[answer] += 1;
  const notes = ratings
    .flatMap(({ answer, note }) => (note?.trim() ? [{ answer, note: note.trim() }] : []))
    .sort(
      (a, b) =>
        answerOrder(a.answer) - answerOrder(b.answer) ||
        (a.note < b.note ? -1 : a.note > b.note ? 1 : 0),
    );
  return { state: 'shown', counts, notes };
}

/**
 * How someone's counts moved since the round before: each answer's count
 * now less its count then. Only when both rounds showed counts.
 */
export function countsMoved(current: CheckinResult, previous: CheckinResult): CheckinCounts | null {
  if (current.state !== 'shown' || previous.state !== 'shown') return null;
  return {
    yes: current.counts.yes - previous.counts.yes,
    partly: current.counts.partly - previous.counts.partly,
    no: current.counts.no - previous.counts.no,
  };
}

/** Why a set of ratings cannot be taken as sent, or null when it can. */
export function ratingsProblem(
  ratings: readonly { rateeId: string }[],
  raterId: string,
  teammates: ReadonlySet<string>,
): 'self' | 'twice' | 'not_teammate' | null {
  const seen = new Set<string>();
  for (const { rateeId } of ratings) {
    if (rateeId === raterId) return 'self';
    if (seen.has(rateeId)) return 'twice';
    if (!teammates.has(rateeId)) return 'not_teammate';
    seen.add(rateeId);
  }
  return null;
}

/**
 * How your teammates' answers about you compare with your own answer to
 * the same question: they rated you higher than you did, lower, or about
 * the same.
 */
export const CHECKIN_VERDICTS = ['same', 'higher', 'lower'] as const;
export type CheckinVerdict = (typeof CHECKIN_VERDICTS)[number];

/** The answers as a scale, lowest first. */
const SCALE_ORDER: readonly CheckinAnswer[] = ['no', 'partly', 'yes'];

/**
 * The rule for the comparison. Put the teammates' answers in order on the
 * scale no, partly, yes and take the middle one; with an even number,
 * the two middle ones. Your own answer below the middle: they rated you
 * higher than you did. Above it: lower. At it, or between the two middle
 * answers: about the same. Null with no teammates' answers to compare.
 */
export function compareSelf(self: CheckinAnswer, counts: CheckinCounts): CheckinVerdict | null {
  const ordered = SCALE_ORDER.flatMap((answer) =>
    Array.from({ length: counts[answer] }, () => SCALE_ORDER.indexOf(answer)),
  );
  if (ordered.length === 0) return null;
  const low = ordered[Math.floor((ordered.length - 1) / 2)]!;
  const high = ordered[Math.floor(ordered.length / 2)]!;
  const mine = SCALE_ORDER.indexOf(self);
  if (mine < low) return 'higher';
  if (mine > high) return 'lower';
  return 'same';
}

/** Your own answer as you see it beside your results, and the line, when counts are shown. */
export type CheckinSelfView = { answer: CheckinAnswer | null; verdict: CheckinVerdict | null };

/**
 * What one person sees of their own answer in a round's results: always
 * their answer, and the comparison only when their teammates' counts are
 * shown, so the line never says more than the counts would.
 */
export function selfViewOf(self: CheckinAnswer | null, result: CheckinResult): CheckinSelfView {
  if (!self || result.state !== 'shown') return { answer: self, verdict: null };
  return { answer: self, verdict: compareSelf(self, result.counts) };
}
