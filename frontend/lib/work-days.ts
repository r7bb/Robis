import { addDays } from './due-date.ts';

/**
 * Working days for a plan: Monday to Friday, as calendar days `YYYY-MM-DD`.
 * A plan counts its time in working days from the start (day 0 is the
 * first); these turn that count into the days on a calendar.
 */

const SATURDAY = 6;
const SUNDAY = 0;
const WEEK = 7;
const WORK_WEEK = 5;
/** The years a plan may start in: due days must stay before 3000. */
const START_YEAR_MIN = 2000;
const START_YEAR_MAX = 2900;

/** Days nobody works on a plan besides weekends, such as public holidays. */
export type DaysOff = ReadonlySet<string>;
const NO_DAYS_OFF: DaysOff = new Set();
/** At most this many days off on one plan. */
export const DAYS_OFF_MAX = 30;

function isWorkDay(day: string, off: DaysOff): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday !== SATURDAY && weekday !== SUNDAY && !off.has(day);
}

/** `day` itself on a working day, or the next one after a weekend or day off. */
function workDayFrom(day: string, off: DaysOff = NO_DAYS_OFF): string {
  let at = day;
  while (!isWorkDay(at, off)) at = addDays(at, 1);
  return at;
}

/** How far ahead a day is looked for among a plan's working days: past any plan's end. */
const DAY_INDEX_HORIZON = 800;

/**
 * Which working day of a plan `day` is, counting the plan's first as 0; null
 * for a day before it, a weekend, a day off, or one further than any plan.
 */
export function workDayIndex(
  start: string,
  day: string,
  off: DaysOff = NO_DAYS_OFF,
): number | null {
  if (!isWorkDay(day, off)) return null;
  let at = workDayFrom(start, off);
  if (day < at) return null;
  for (let index = 0; index <= DAY_INDEX_HORIZON; index += 1) {
    if (at === day) return index;
    at = workDayFrom(addDays(at, 1), off);
  }
  return null;
}

/** Where a plan starts unless told otherwise: the next working day after today. */
export function nextWorkDay(today: string): string {
  return workDayFrom(addDays(today, 1));
}

/**
 * The working day `count` on from `start`, which is day 0 (a start on a
 * weekend or a day off means the next working day).
 */
export function workDayOn(start: string, count: number, off: DaysOff = NO_DAYS_OFF): string {
  let at = workDayFrom(start, off);
  const whole = Math.max(0, Math.floor(count));
  if (off.size === 0) {
    // A whole working week is a calendar week, weekday to the same weekday.
    at = addDays(at, Math.floor(whole / WORK_WEEK) * WEEK);
    for (let left = whole % WORK_WEEK; left > 0; left -= 1) at = workDayFrom(addDays(at, 1));
    return at;
  }
  for (let left = whole; left > 0; left -= 1) at = workDayFrom(addDays(at, 1), off);
  return at;
}

/**
 * The working day a stretch of the plan ends on: `end` is counted in days
 * from the start, so a task from 0 to 1 ends on day 0, and one from 1 to
 * 2.5 on day 2. Never before the day it starts.
 */
export function endDayOf(
  start: string,
  from: number,
  end: number,
  off: DaysOff = NO_DAYS_OFF,
): string {
  return workDayOn(start, Math.max(Math.floor(from), Math.ceil(end) - 1), off);
}

/** The days off as given, kept only if real days, each once, in order, at most `max`. */
export function daysOffOf(days: readonly string[], max = DAYS_OFF_MAX): string[] {
  const kept = days.filter((day) => usableStart(day) !== null);
  return [...new Set(kept)].sort().slice(0, max);
}

/**
 * The workspace's days off a plan starts with: those on or after the day it
 * starts, nearest first, as many as one plan holds.
 */
export function upcomingDaysOff(days: readonly string[], from: string): string[] {
  return daysOffOf(
    days.filter((day) => day >= from),
    DAYS_OFF_MAX,
  );
}

/** The start day typed in, when it is a day a plan can be dated from; null otherwise. */
export function usableStart(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  // Parsing rolls a day that does not exist (30 February) over to the next
  // month, so it must come back the same to count.
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return null;
  const year = Number(day.slice(0, 4));
  return year >= START_YEAR_MIN && year <= START_YEAR_MAX ? day : null;
}
