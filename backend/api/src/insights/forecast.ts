import {
  FORECAST_HORIZON_WEEKS,
  FORECAST_MIN_WEEKS,
  FORECAST_TRIALS,
  FORECAST_WEEKS,
  type ForecastState,
} from '@robis/shared';

/**
 * When open work will be done, from the team's own history: a Monte Carlo
 * forecast over the weeks the board actually had. Pure functions, so every
 * rule is checked against hand-worked answers without a database
 * (tests/forecast.test.ts).
 *
 * The rules, as the page states them:
 * - History is issues finished per seven-day step, counted back from now,
 *   over at most twelve weeks and never before the board began (or its first
 *   finish in the window, for work brought in from elsewhere), so a young
 *   board is not dragged down by weeks it did not exist.
 * - With fewer than three weeks that finished anything there is no
 *   forecast, only the count; a guess from two weeks would look like more.
 * - Each run replays the future a week at a time, each week's count drawn at
 *   random from the history, until the open work is done; the last week is
 *   taken pro rata, so a run that needs two of a week's four finishes
 *   finishes halfway through it.
 * - Half the runs finish by the first date ("likely"), 85 in 100 by the
 *   second ("almost surely"). Runs still going after two years are counted
 *   as not finishing at all.
 */

const DAYS_PER_WEEK = 7;
export const WEEK_MS = DAYS_PER_WEEK * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Half the runs finish by this one. */
export const LIKELY = 0.5;
/** Eighty-five in a hundred finish by this one. */
export const ALMOST_SURELY = 0.85;

/**
 * A small seedable generator (mulberry32): the same seed gives the same
 * numbers, so a forecast is the same all day and a test is exact.
 * Numbers in [0, 1).
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** A 32-bit seed from text (FNV-1a), such as a release's id and today's date. */
export function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * How many weeks of history there are: the seven-day steps back from now to
 * `since`, a part week counted whole, at most `FORECAST_WEEKS`.
 */
export function historyWeeks(since: Date, now: Date): number {
  const span = now.getTime() - since.getTime();
  if (span <= 0) return 0;
  return Math.min(FORECAST_WEEKS, Math.ceil(span / WEEK_MS));
}

/**
 * Finishes per week, oldest first, over the last `weeks` seven-day steps
 * back from now, from counts the database grouped by whole weeks ago (0:
 * the last seven days; below 0, a moment ahead on another clock, counts as
 * now). Weeks further back than `weeks` are left out.
 */
export function throughputSeries(
  rows: readonly { weeksAgo: number; count: number }[],
  weeks: number,
): number[] {
  const counts = new Array<number>(weeks).fill(0);
  for (const { weeksAgo, count } of rows) {
    const index = weeks - 1 - Math.max(0, weeksAgo);
    if (index >= 0) counts[index] = counts[index]! + count;
  }
  return counts;
}

/** Weeks in which anything was finished. */
export function weeksWithDone(series: readonly number[]): number {
  return series.filter((n) => n > 0).length;
}

/**
 * Days each run took to finish `remaining` issues, sorted, shortest first;
 * Infinity for a run not done within the horizon. Day 1 is today: a run
 * that finishes within the first seventh of its first week took one day.
 */
export function simulate({
  remaining,
  throughput,
  trials = FORECAST_TRIALS,
  horizonWeeks = FORECAST_HORIZON_WEEKS,
  random,
}: {
  remaining: number;
  throughput: readonly number[];
  trials?: number;
  horizonWeeks?: number;
  random: () => number;
}): number[] {
  if (remaining <= 0) return new Array<number>(trials).fill(0);
  if (throughput.every((n) => n <= 0)) return new Array<number>(trials).fill(Infinity);
  const days: number[] = [];
  for (let trial = 0; trial < trials; trial++) {
    days.push(oneRun(remaining, throughput, horizonWeeks, random));
  }
  return days.sort((a, b) => a - b);
}

function oneRun(
  remaining: number,
  throughput: readonly number[],
  horizonWeeks: number,
  random: () => number,
): number {
  let left = remaining;
  for (let week = 0; week < horizonWeeks; week++) {
    const finished = throughput[Math.floor(random() * throughput.length)]!;
    if (finished >= left) {
      return week * DAYS_PER_WEEK + Math.max(1, Math.ceil((DAYS_PER_WEEK * left) / finished));
    }
    left -= finished;
  }
  return Infinity;
}

/**
 * The days by which a share `p` of the runs had finished (nearest rank):
 * at least that share took this long or less. Infinity when that many did
 * not finish within the horizon.
 */
export function percentileDays(sortedDays: readonly number[], p: number): number {
  if (sortedDays.length === 0) throw new RangeError('percentile of nothing');
  const rank = Math.min(sortedDays.length, Math.max(1, Math.ceil(p * sortedDays.length)));
  return sortedDays[rank - 1]!;
}

/** The share of runs finished within `days` days, 0 to 1. */
export function chanceWithin(sortedDays: readonly number[], days: number): number {
  if (sortedDays.length === 0) return 0;
  let within = 0;
  for (const d of sortedDays) {
    if (d > days) break;
    within++;
  }
  return within / sortedDays.length;
}

/** `YYYY-MM-DD` plus `days` calendar days. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Calendar days from `from` to `to`, both counted: the same day is one. */
export function daysThrough(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

/** The day a run of `days` days finishes on, or null for one that never does. */
function finishDay(today: string, days: number): string | null {
  return Number.isFinite(days) ? addDays(today, Math.max(0, days - 1)) : null;
}

export type Forecast = {
  state: ForecastState;
  likelyOn: string | null;
  surelyOn: string | null;
  /** The chance of finishing by `by`, when there is a forecast and a day to ask about. */
  chance: number | null;
};

/**
 * The whole forecast for some open work: whether there is one, its two
 * dates, and the chance of being done by `by` (a cycle's last day, or the
 * day a release is aimed at) if that day has not passed.
 */
export function forecast({
  remaining,
  throughput,
  today,
  by,
  random,
  trials = FORECAST_TRIALS,
}: {
  remaining: number;
  throughput: readonly number[];
  today: string;
  by: string | null;
  random: () => number;
  trials?: number;
}): Forecast {
  if (remaining <= 0)
    return { state: 'nothing_open', likelyOn: null, surelyOn: null, chance: null };
  if (weeksWithDone(throughput) < FORECAST_MIN_WEEKS) {
    return { state: 'too_little_history', likelyOn: null, surelyOn: null, chance: null };
  }
  const days = simulate({ remaining, throughput, trials, random });
  return {
    state: 'forecast',
    likelyOn: finishDay(today, percentileDays(days, LIKELY)),
    surelyOn: finishDay(today, percentileDays(days, ALMOST_SURELY)),
    chance: by !== null && by >= today ? chanceWithin(days, daysThrough(today, by)) : null,
  };
}
