/**
 * What's new as a record of shipping: which days something shipped, how
 * much, and the plain figures that fall out of the dates. Everything here
 * is worked out from the changelog's own entries, so nothing on the page
 * is a number someone typed. No React, so tested alone.
 *
 * Dates are the changelog's calendar days (`2026-12-23`), read as UTC
 * midnight so the arithmetic never crosses a clock change.
 */

type Dated = { date: string; title: string };

const DAY_MS = 86_400_000;
const DAYS_IN_WEEK = 7;

/** How far back the shipping grid reaches: half a year reads at a glance, more turns to dust on a phone. */
export const SHIPPING_WEEKS = 26;

/**
 * The counts at which a day turns a shade brighter. Fixed rather than
 * scaled to the busiest day, so a quiet month does not look busy only
 * because the month before it was quieter.
 */
const LEVEL_FROM = [1, 3, 10, 25] as const;

export type Level = 0 | 1 | 2 | 3 | 4;

export type ShippingDay = {
  date: string;
  count: number;
  level: Level;
  /** The entry the day opens with in the list (its newest), or null when nothing shipped. */
  first: string | null;
  /** Before the first entry or after the newest: drawn as a gap, not as a quiet day. */
  outside: boolean;
};

export type ShippingWeek = {
  /** The Monday the week starts on. */
  start: string;
  days: readonly ShippingDay[];
  /** The month's short name, on the first week that holds its first day. */
  month: string | null;
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const addDays = (date: string, days: number) => toDate(toTime(date) + days * DAY_MS);

/** Whole days from `from` to `to`; negative when `to` comes first. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS);
}

/** Monday as 0 through Sunday as 6, the way a European week is read. */
const weekday = (date: string) => (new Date(toTime(date)).getUTCDay() + 6) % DAYS_IN_WEEK;

const monthName = (date: string) => MONTHS[Number(date.slice(5, 7)) - 1] ?? '';

/**
 * "23 December 2026". Written out by hand rather than with `Intl`, so the
 * server and the browser always print the same words and the page never
 * changes as it wakes up.
 */
export function longDate(date: string): string {
  return `${Number(date.slice(8, 10))} ${monthName(date)} ${date.slice(0, 4)}`;
}

/** "23 Dec". */
export function shortDate(date: string): string {
  return `${Number(date.slice(8, 10))} ${monthName(date).slice(0, 3)}`;
}

export function levelOf(count: number): Level {
  let level = 0;
  for (const from of LEVEL_FROM) if (count >= from) level += 1;
  return level as Level;
}

/** How many entries each day holds, and the first of them as the list runs (newest first). */
function tally(entries: readonly Dated[]): Map<string, { count: number; first: string }> {
  const days = new Map<string, { count: number; first: string }>();
  for (const entry of entries) {
    const day = days.get(entry.date);
    days.set(entry.date, day ? { ...day, count: day.count + 1 } : { count: 1, first: entry.title });
  }
  return days;
}

function bounds(entries: readonly Dated[]): { first: string; last: string } | null {
  if (entries.length === 0) return null;
  const sorted = entries.map((entry) => entry.date).sort();
  return { first: sorted[0]!, last: sorted[sorted.length - 1]! };
}

/**
 * The grid of a contribution graph: whole weeks, Monday first, from the
 * week of the first entry (or `weeks` back, if that is later) to the week
 * of the newest. Ends at the newest entry rather than today, so the page
 * reads the same whenever it was built.
 */
export function shippingWeeks(
  entries: readonly Dated[],
  weeks: number = SHIPPING_WEEKS,
): ShippingWeek[] {
  const span = bounds(entries);
  if (!span) return [];
  const days = tally(entries);
  const lastMonday = addDays(span.last, -weekday(span.last));
  const earliestMonday = addDays(lastMonday, -(weeks - 1) * DAYS_IN_WEEK);
  const firstMonday = addDays(span.first, -weekday(span.first));
  const start = firstMonday > earliestMonday ? firstMonday : earliestMonday;
  const count = daysBetween(start, lastMonday) / DAYS_IN_WEEK + 1;

  return Array.from({ length: count }, (_, index) => {
    const monday = addDays(start, index * DAYS_IN_WEEK);
    const week = Array.from({ length: DAYS_IN_WEEK }, (_, offset): ShippingDay => {
      const date = addDays(monday, offset);
      const day = days.get(date);
      return {
        date,
        count: day?.count ?? 0,
        level: levelOf(day?.count ?? 0),
        first: day?.first ?? null,
        outside: date < span.first || date > span.last,
      };
    });
    // The first column names its month even when the 1st fell before the grid starts.
    const opensMonth = week.find((day) => day.date.endsWith('-01'));
    const firstShown = week.find((day) => !day.outside) ?? week[0]!;
    const month = opensMonth?.date ?? (index === 0 ? firstShown.date : null);
    return { start: monday, days: week, month: month ? monthName(month).slice(0, 3) : null };
  });
}

export type ShippingStats = {
  entries: number;
  /** Days on which at least one entry shipped. */
  days: number;
  first: string;
  last: string;
  /** The longest run of days in a row with something shipped, and where it ended. */
  streak: { days: number; to: string };
  busiest: { date: string; count: number };
};

export function shippingStats(entries: readonly Dated[]): ShippingStats | null {
  const span = bounds(entries);
  if (!span) return null;
  const days = [...tally(entries)].sort(([a], [b]) => (a < b ? -1 : 1));
  let run = 0;
  let previous: string | null = null;
  let streak = { days: 0, to: span.first };
  let busiest = { date: span.first, count: 0 };
  for (const [date, { count }] of days) {
    run = previous && daysBetween(previous, date) === 1 ? run + 1 : 1;
    if (run > streak.days) streak = { days: run, to: date };
    // Strictly more: on a tie the earlier day keeps it, so the answer never wobbles.
    if (count > busiest.count) busiest = { date, count };
    previous = date;
  }
  return { entries: entries.length, days: days.length, ...span, streak, busiest };
}

/** How many entries each area holds, in the order given, leaving out areas with none. */
export function areaCounts<A extends string>(
  entries: readonly { area: A }[],
  areas: readonly A[],
): { area: A; count: number }[] {
  return areas
    .map((area) => ({ area, count: entries.filter((entry) => entry.area === area).length }))
    .filter(({ count }) => count > 0);
}

/** Today on this device's own calendar, as the changelog writes a day. */
export function localDay(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** How long ago a day was, in the words a person would use. */
export function shippedAgo(date: string, today: string): string {
  const days = daysBetween(date, today);
  // A reader a time zone ahead of the build can see tomorrow's date: still today.
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / DAYS_IN_WEEK)} weeks ago`;
  return `on ${longDate(date)}`;
}
