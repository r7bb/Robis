import { addDays } from '@robis/shared';
import type { Day } from './week-model.ts';

/**
 * The small month beside the week title, for going straight to a week:
 * pure date arithmetic on wall dates, so it holds in any zone.
 */

const WEEK = 7;
const MONDAY_FIRST = 6;

export type Month = { year: number; month: number };

const midnight = (year: number, month: number, day: number): Day => ({
  year,
  month,
  day,
  hour: 0,
  minute: 0,
});

function daysIn({ year, month }: Month): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Monday-first weeks covering the whole month, with the days either side filling the rows. */
export function monthWeeks({ year, month }: Month): Day[][] {
  const first = midnight(year, month, 1);
  const weekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const start = addDays(first, -((weekday + MONDAY_FIRST) % WEEK));
  const last = midnight(year, month, daysIn({ year, month }));
  const weeks: Day[][] = [];
  for (let monday = start; ; monday = addDays(monday, WEEK)) {
    weeks.push(Array.from({ length: WEEK }, (_, i) => addDays(monday, i)));
    const sunday = addDays(monday, WEEK - 1);
    if (
      Date.UTC(sunday.year, sunday.month - 1, sunday.day) >=
      Date.UTC(last.year, last.month - 1, last.day)
    ) {
      return weeks;
    }
  }
}

/** The month `by` months on (or back). */
export function stepMonth({ year, month }: Month, by: number): Month {
  const index = year * 12 + (month - 1) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** The same day of the month `by` months on, kept inside a shorter month. */
function sameDayMonthsOn(day: Day, by: number): Day {
  const to = stepMonth(day, by);
  return midnight(to.year, to.month, Math.min(day.day, daysIn(to)));
}

/**
 * Where the focus goes from `day` on a key, as in a date picker: arrows by
 * a day or a week, Home and End to the week's ends, Page Up and Page Down
 * by a month. Null for any other key.
 */
export function stepFocus(day: Day, key: string): Day | null {
  const weekday =
    (new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay() + MONDAY_FIRST) % WEEK;
  switch (key) {
    case 'ArrowLeft':
      return addDays(day, -1);
    case 'ArrowRight':
      return addDays(day, 1);
    case 'ArrowUp':
      return addDays(day, -WEEK);
    case 'ArrowDown':
      return addDays(day, WEEK);
    case 'Home':
      return addDays(day, -weekday);
    case 'End':
      return addDays(day, WEEK - 1 - weekday);
    case 'PageUp':
      return sameDayMonthsOn(day, -1);
    case 'PageDown':
      return sameDayMonthsOn(day, 1);
    default:
      return null;
  }
}
