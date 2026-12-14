/**
 * The days and times demo:day works with, in this machine's own zone, as a
 * browser here would see them: pure, so they are tested without a stack.
 */

import { pickWeighted, type Random } from './plan.ts';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Days of history the home's activity river shows, today included. */
export const HISTORY_DAYS = 14;

/** Local midnight at the start of `now`'s day, `offset` days on. */
export function localMidnight(now: Date, offset = 0): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
}

/** A local calendar day as the API takes it, `2026-12-14`, `offset` days from `now`'s. */
export function localDay(now: Date, offset = 0): string {
  const day = localMidnight(now, offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** What an issue given to the owner is due, and how pressing it is. */
export type DueSlot = { dueOffset: number | null; priority: 'HIGH' | 'URGENT' | 'MEDIUM' | 'LOW' };

/** Due days spread over overdue, today, tomorrow, later this week and none. */
export const DUE_SLOTS: readonly DueSlot[] = [
  { dueOffset: -3, priority: 'URGENT' },
  { dueOffset: -1, priority: 'HIGH' },
  { dueOffset: 0, priority: 'HIGH' },
  { dueOffset: 0, priority: 'MEDIUM' },
  { dueOffset: 1, priority: 'MEDIUM' },
  { dueOffset: 2, priority: 'MEDIUM' },
  { dueOffset: 4, priority: 'LOW' },
  { dueOffset: null, priority: 'LOW' },
];

/** `dueOffset` as a day for the API, or null for none. */
export const dueOn = (now: Date, slot: DueSlot) =>
  slot.dueOffset === null ? null : localDay(now, slot.dueOffset);

const QUARTER_HOUR_MS = 15 * MINUTE_MS;
const HALF_HOUR_MS = 30 * MINUTE_MS;
/** The morning standup, at half past nine. */
const STANDUP_MINUTES = 9 * 60 + 30;
/** The later meeting starts this long after the next half hour. */
const LATER_GAP_MS = 60 * MINUTE_MS;
/** Nothing starts in the last half hour of the day. */
const LAST_START_MS = DAY_MS - HALF_HOUR_MS;

/**
 * When the day's three meetings start: the standup at half past nine, one
 * under way now (begun at the quarter hour before last), and one later,
 * an hour after the next half hour. All on today, however late it is.
 */
export function meetingStarts(now: Date): [Date, Date, Date] {
  const midnight = localMidnight(now).getTime();
  const within = (at: number) =>
    new Date(Math.min(Math.max(at, midnight), midnight + LAST_START_MS));
  const quarter = Math.floor(now.getTime() / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
  const nextHalf = Math.ceil(now.getTime() / HALF_HOUR_MS) * HALF_HOUR_MS;
  return [
    within(midnight + STANDUP_MINUTES * MINUTE_MS),
    within(quarter - QUARTER_HOUR_MS),
    within(nextHalf + LATER_GAP_MS),
  ];
}

/** A weekend day is quiet; Saturday is 6 and Sunday 0. */
const WEEKEND_WEIGHT = 0.12;

/**
 * How busy each of the last fourteen days was, index 0 being today:
 * weekdays far busier than weekends, the recent week a little busier than
 * the one before, and each day a little different from the next. Today
 * takes `todayShare` of the whole.
 */
export function dayWeights(now: Date, random: Random, todayShare: number): number[] {
  const past = Array.from({ length: HISTORY_DAYS - 1 }, (_, i) => {
    const daysAgo = i + 1;
    const weekday = localMidnight(now, -daysAgo).getDay();
    const base = weekday === 0 || weekday === 6 ? WEEKEND_WEIGHT : 1;
    const trend = 0.75 + 0.25 * (1 - daysAgo / (HISTORY_DAYS - 1));
    const noise = 0.6 + 0.8 * random();
    return base * trend * noise;
  });
  const pastTotal = past.reduce((sum, weight) => sum + weight, 0);
  return [(pastTotal * todayShare) / (1 - todayShare), ...past];
}

/** Working hours, as minutes into the day: from half past eight to half past six. */
const WORK_START_MINUTES = 8 * 60 + 30;
const WORK_SPAN_MINUTES = 10 * 60;

/**
 * A moment on one of the past days, picked by `weights`, in working hours;
 * null when the pick is today, which keeps its own time.
 */
export function pastMoment(weights: readonly number[], now: Date, random: Random): Date | null {
  const daysAgo = pickWeighted(
    weights.map((weight, value) => ({ value, weight })),
    random,
  );
  if (!daysAgo) return null;
  const minutes = WORK_START_MINUTES + Math.floor(random() * WORK_SPAN_MINUTES);
  return new Date(localMidnight(now, -daysAgo).getTime() + minutes * MINUTE_MS);
}
