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

function isWorkDay(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday !== SATURDAY && weekday !== SUNDAY;
}

/** `day` itself on a weekday, or the Monday after a weekend. */
function workDayFrom(day: string): string {
  let at = day;
  while (!isWorkDay(at)) at = addDays(at, 1);
  return at;
}

/** Where a plan starts unless told otherwise: the next working day after today. */
export function nextWorkDay(today: string): string {
  return workDayFrom(addDays(today, 1));
}

/** The working day `count` on from `start`, which is day 0 (a weekend start means its Monday). */
export function workDayOn(start: string, count: number): string {
  let at = workDayFrom(start);
  const whole = Math.max(0, Math.floor(count));
  // A whole working week is a calendar week, weekday to the same weekday.
  at = addDays(at, Math.floor(whole / WORK_WEEK) * WEEK);
  for (let left = whole % WORK_WEEK; left > 0; left -= 1) at = workDayFrom(addDays(at, 1));
  return at;
}

/**
 * The working day a stretch of the plan ends on: `end` is counted in days
 * from the start, so a task from 0 to 1 ends on day 0, and one from 1 to
 * 2.5 on day 2. Never before the day it starts.
 */
export function endDayOf(start: string, from: number, end: number): string {
  return workDayOn(start, Math.max(Math.floor(from), Math.ceil(end) - 1));
}

/** The start day typed in, when it is a day a plan can be dated from; null otherwise. */
export function usableStart(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return null;
  const year = Number(day.slice(0, 4));
  return year >= START_YEAR_MIN && year <= START_YEAR_MAX ? day : null;
}
