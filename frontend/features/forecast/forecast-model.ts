import type { contracts, ResponseOf } from '@robis/shared';
import { dayLine } from '../../lib/i18n/format.ts';
import { plural } from '../insights/flow-model.ts';

/**
 * A forecast as the release page and the cycle bar word it: pure, so every
 * sentence is tested without a browser. Every forecast says what it is
 * based on, and with too little history it says so in counts instead of
 * giving a date.
 */

export type Forecast = ResponseOf<(typeof contracts)['releases.forecast']>['forecast'];

export const forecastKey = (workspaceId: string, kind: 'release' | 'cycle', id: string) =>
  ['forecast', workspaceId, kind, id] as const;

const DAY_MS = 86_400_000;
/** Beyond about half a year a day is said with its year, so next January is not this one. */
const YEAR_AFTER_DAYS = 180;
/** Chances are said to the nearest five in a hundred; anything finer is noise from the runs. */
const STEP = 5;
const PERCENT = 100;
/** Below even odds a cycle's line also says when the work is likely done. */
const LIKELY_SHARE = 0.5;

/** A day a forecast names: "Mon 12 Jan", with the year when it is far off. */
export function forecastDay(day: string, today: string): string {
  const apart = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS;
  return apart <= YEAR_AFTER_DAYS ? dayLine(day) : `${dayLine(day)} ${day.slice(0, 4)}`;
}

/** The two dates, or why there are none. */
export function finishLine(forecast: Forecast): string {
  const { state, likelyOn, surelyOn, today } = forecast;
  if (state === 'nothing_open') return 'Nothing left open to forecast.';
  if (state === 'too_little_history') return 'Too little history to forecast yet.';
  if (likelyOn === null) return 'Not within two years at the recent pace.';
  const likely = forecastDay(likelyOn, today);
  if (surelyOn === null) return `Likely by ${likely}, though some runs take over two years.`;
  if (surelyOn === likelyOn) return `Almost surely by ${likely}.`;
  return `Likely by ${likely}, almost surely by ${forecastDay(surelyOn, today)}.`;
}

/** "About a 70% chance", rounded to the nearest five, never 0% or 100% from a sample. */
export function chanceWords(chance: number): string {
  const percent = Math.round((chance * PERCENT) / STEP) * STEP;
  if (percent <= 0) return 'Under a 5% chance';
  if (percent >= PERCENT) return 'Over a 95% chance';
  return `About ${percent === 80 || percent === 85 ? 'an' : 'a'} ${percent}% chance`;
}

/** The chance of being done by a release's day: "About a 40% chance by its day, Fri 9 Jan." */
export function releaseChanceLine(forecast: Forecast): string | null {
  if (forecast.chance === null || forecast.by === null) return null;
  return `${chanceWords(forecast.chance)} by its day, ${forecastDay(forecast.by, forecast.today)}.`;
}

/** A cycle's line: the chance its open issues are done by its last day. */
export function cycleChanceLine(forecast: Forecast): string | null {
  const open = plural(forecast.remaining, 'open issue');
  if (forecast.state === 'too_little_history') {
    return `Too little history to forecast its ${open} yet.`;
  }
  if (forecast.chance === null || forecast.by === null) return null;
  const line = `${chanceWords(forecast.chance)} of finishing its ${open} by ${forecastDay(forecast.by, forecast.today)}`;
  // Short of even odds, when it is likely done is the more useful half.
  if (forecast.chance < LIKELY_SHARE && forecast.likelyOn !== null) {
    return `${line}; likely by ${forecastDay(forecast.likelyOn, forecast.today)}.`;
  }
  return `${line}.`;
}

/** The boards counted, as a reader would list them. */
function boardsWords(boards: readonly string[]): string {
  if (boards.length === 1) return boards[0]!;
  if (boards.length === 2) return `${boards[0]} and ${boards[1]}`;
  return `${boards.length} boards`;
}

/** A weekly average said as a person would: "about 3 a week", "under one a week". */
function paceWords(throughput: readonly number[]): string {
  const total = throughput.reduce((sum, n) => sum + n, 0);
  const average = throughput.length > 0 ? total / throughput.length : 0;
  if (average === 0) return 'nothing finished';
  if (average < 1) return 'under one a week';
  return `about ${Math.round(average)} a week`;
}

/** What it rests on: how many weeks, which boards, and the pace. */
export function basisLine(forecast: Forecast): string {
  const { throughput, weeksWithDone, minWeeks, boards } = forecast.history;
  const weeks = plural(throughput.length, 'week');
  if (forecast.state === 'too_little_history') {
    const on = boards.length > 0 ? ` on ${boardsWords(boards)}` : '';
    if (weeksWithDone === 0) {
      const when = throughput.length > 0 ? ` in the last ${weeks}` : ' yet';
      return `Nothing finished${on}${when}; a forecast needs ${minWeeks} weeks with finished work.`;
    }
    return `Work was finished${on} in ${plural(weeksWithDone, 'week')} of the last ${throughput.length}; a forecast needs ${minWeeks}.`;
  }
  return `Based on ${weeks} of finished work on ${boardsWords(boards)}, ${paceWords(throughput)}.`;
}

/** The method, in two sentences, for "How is this worked out?". */
export function methodLines(forecast: Forecast, kind: 'release' | 'cycle'): string[] {
  const weeks = plural(forecast.history.throughput.length, 'week');
  const by = kind === 'cycle' ? 'its last day' : 'its day';
  return [
    `The coming weeks are played out ${forecast.trials.toLocaleString('en-GB')} times, each week taking the count of issues finished in one of the last ${weeks}, picked at random, until ${forecast.remaining === 1 ? 'the open issue is' : `the ${forecast.remaining} open issues are`} done.`,
    `Half the runs finish by the first date and 85 in 100 by the second; the chance is the share done by ${by}. Weeks with nothing finished count too, and it needs ${forecast.history.minWeeks} weeks with finished work to say anything.`,
  ];
}
