/**
 * Working days, Monday to Friday, on calendar days written `YYYY-MM-DD`, so
 * there is no time of day or zone to get wrong. Used to move due days by
 * the working days something they wait on moved.
 */

const DAY_MS = 86_400_000;
const SATURDAY = 6;
const SUNDAY = 0;

/** The furthest, in working days, issues are moved at once when what they wait on moves. */
export const SHIFT_WORK_DAYS_MAX = 60;

function isWeekend(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === SATURDAY || weekday === SUNDAY;
}

function dayAfter(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

/** `day` moved on by `count` working days: Friday and one is Monday, as is Saturday and one. */
export function addWorkDays(day: string, count: number): string {
  let at = day;
  for (let left = Math.floor(count); left > 0; ) {
    at = dayAfter(at);
    if (!isWeekend(at)) left -= 1;
  }
  return at;
}

/**
 * How many working days `to` is past `from`: Friday to Monday is one, and a
 * weekend day to the next is none. Zero when `to` is not later. Counting
 * stops just past the most issues are ever moved by, so far-off days cost
 * nothing; anything above the cap means "too far to move together".
 */
export function workDaysBetween(from: string, to: string): number {
  let count = 0;
  for (let at = from; at < to && count <= SHIFT_WORK_DAYS_MAX; ) {
    at = dayAfter(at);
    if (!isWeekend(at)) count += 1;
  }
  return count;
}
