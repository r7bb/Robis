import type { Locale } from '../../lib/i18n/locales.ts';
import { PROFILE_DATE_TAG } from './profile-model.ts';

/**
 * A profile's year of work as a grid: 53 weeks of 7 days, Monday first,
 * ending with this week, each day with how much was done, and the year's
 * total and longest run of days with something in them. Plain dates (the
 * viewer's own calendar days), so it is the same wherever it is drawn.
 */

export type ActivityDay = { day: string; count: number };
export type Cell = { day: string; count: number; future: boolean };

const WEEKS = 53;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Shades past none: 1 to 4. */
const LEVELS = 4;

const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The longest run of consecutive days with something done. */
export function longestRunOf(days: readonly ActivityDay[]): number {
  const times = days
    .filter((d) => d.count > 0)
    .map((d) => toTime(d.day))
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let last = Number.NEGATIVE_INFINITY;
  for (const time of times) {
    run = time - last === DAY_MS ? run + 1 : 1;
    best = Math.max(best, run);
    last = time;
  }
  return best;
}

/**
 * The run of days going now: consecutive days with something done, back
 * from today, or from yesterday while today is still empty (a run is not
 * over until a whole day has passed without anything).
 */
function currentRunOf(days: readonly ActivityDay[], today: string): number {
  const done = new Set(days.filter((d) => d.count > 0).map((d) => d.day));
  let time = toTime(today);
  if (!done.has(toDay(time))) time -= DAY_MS;
  let run = 0;
  while (done.has(toDay(time))) {
    run += 1;
    time -= DAY_MS;
  }
  return run;
}

/** The grid for the year up to `today`, from the days with something done. */
export function yearGrid(
  days: readonly ActivityDay[],
  today: string,
): { weeks: Cell[][]; total: number; longestRun: number; currentRun: number } {
  const counts = new Map(days.map((d) => [d.day, d.count]));
  const todayTime = toTime(today);
  // Monday of this week, then back 52 weeks.
  const weekday = (new Date(todayTime).getUTCDay() + 6) % 7;
  const start = todayTime - (weekday + (WEEKS - 1) * 7) * DAY_MS;
  const weeks: Cell[][] = Array.from({ length: WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, d) => {
      const time = start + (week * 7 + d) * DAY_MS;
      const day = toDay(time);
      return { day, count: counts.get(day) ?? 0, future: time > todayTime };
    }),
  );
  const shown = new Set(weeks.flat().map((cell) => cell.day));
  const total = days.filter((d) => shown.has(d.day)).reduce((sum, d) => sum + d.count, 0);
  return {
    weeks,
    total,
    longestRun: longestRunOf(days),
    currentRun: currentRunOf(days, today),
  };
}

/** Each count's shade, 0 for none and 1 to 4 by its share of the busiest day. */
export function activityLevels(counts: readonly number[]): number[] {
  const most = Math.max(0, ...counts);
  return counts.map((count) => (count <= 0 || most === 0 ? 0 : Math.ceil((count / most) * LEVELS)));
}

/** A day on the grid: its week (column) and weekday (row, Monday 0). */
export type GridSpot = { column: number; row: number };

const STEPS: Readonly<Record<string, GridSpot>> = {
  ArrowLeft: { column: -1, row: 0 },
  ArrowRight: { column: 1, row: 0 },
  ArrowUp: { column: 0, row: -1 },
  ArrowDown: { column: 0, row: 1 },
};

/**
 * Where an arrow key moves on the grid: a week left or right, a day up or
 * down, Home and End to the first day and to today. Never off the grid and
 * never onto a day still to come; null for any other key.
 */
export function stepSpot(weeks: readonly Cell[][], at: GridSpot, key: string): GridSpot | null {
  const lastWeek = weeks.length - 1;
  const todayRow = Math.max(0, (weeks[lastWeek] ?? []).findIndex((cell) => cell.future) - 1);
  const today = weeks[lastWeek]?.some((cell) => cell.future)
    ? { column: lastWeek, row: todayRow }
    : { column: lastWeek, row: 6 };
  if (key === 'Home') return { column: 0, row: 0 };
  if (key === 'End') return today;
  const step = STEPS[key];
  if (!step) return null;
  const column = Math.min(Math.max(at.column + step.column, 0), lastWeek);
  const row = Math.min(Math.max(at.row + step.row, 0), 6);
  return weeks[column]?.[row]?.future ? today : { column, row };
}

/** "Mon 1 Dec": a day of the year as people say it. */
export function dayName(day: string, locale: Locale = 'en'): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(PROFILE_DATE_TAG[locale], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A month's short name over the grid, 1 for January: English as it always
 * read ("Sep", not "Sept"), any other language as its own calendar says it.
 */
export function monthName(month: number, locale: Locale = 'en'): string {
  if (locale === 'en') return MONTHS[month - 1] ?? '';
  return new Intl.DateTimeFormat(PROFILE_DATE_TAG[locale], {
    month: 'short',
    timeZone: 'UTC',
  }).format(Date.UTC(2026, month - 1, 15));
}
