/**
 * Working days, Monday to Friday less any days off, on calendar days written
 * `YYYY-MM-DD`, so there is no time of day or zone to get wrong. Used to move
 * due days by the working days something they wait on moved.
 */

const DAY_MS = 86_400_000;
const SATURDAY = 6;
const SUNDAY = 0;

/** The furthest, in working days, issues are moved at once when what they wait on moves. */
export const SHIFT_WORK_DAYS_MAX = 60;

/** At most this many days off, such as public holidays, kept for a workspace. */
export const WORKSPACE_DAYS_OFF_MAX = 60;

/** At most this many days away kept for one person. */
export const TIME_OFF_MAX = 60;

/** Days nobody works besides weekends, such as public holidays. */
type DaysOff = ReadonlySet<string>;
const NO_DAYS_OFF: DaysOff = new Set();

function isWorkDay(day: string, off: DaysOff): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday !== SATURDAY && weekday !== SUNDAY && !off.has(day);
}

function dayAfter(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

/**
 * `day` moved on by `count` working days: Friday and one is Monday, as is
 * Saturday and one, and a day off is stepped over as a weekend is.
 */
export function addWorkDays(day: string, count: number, off: DaysOff = NO_DAYS_OFF): string {
  let at = day;
  for (let left = Math.floor(count); left > 0; ) {
    at = dayAfter(at);
    if (isWorkDay(at, off)) left -= 1;
  }
  return at;
}

/**
 * How many working days `to` is past `from`: Friday to Monday is one, and a
 * weekend day or day off to the next is none. Zero when `to` is not later. Counting
 * stops just past the most issues are ever moved by, so far-off days cost
 * nothing; anything above the cap means "too far to move together".
 */
export function workDaysBetween(from: string, to: string, off: DaysOff = NO_DAYS_OFF): number {
  let count = 0;
  for (let at = from; at < to && count <= SHIFT_WORK_DAYS_MAX; ) {
    at = dayAfter(at);
    if (isWorkDay(at, off)) count += 1;
  }
  return count;
}
