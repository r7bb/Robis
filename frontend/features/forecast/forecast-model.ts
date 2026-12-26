import type { contracts, ResponseOf } from '@robis/shared';
import { dayLine } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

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
export function finishLine(forecast: Forecast, locale: Locale = 'en'): string {
  const { state, likelyOn, surelyOn, today } = forecast;
  if (state === 'nothing_open') return translate(locale, 'forecast.nothingOpen');
  if (state === 'too_little_history') return translate(locale, 'forecast.tooLittle');
  if (likelyOn === null) return translate(locale, 'forecast.notWithin');
  const likely = forecastDay(likelyOn, today);
  if (surelyOn === null) return translate(locale, 'forecast.likelyLong', { likely });
  if (surelyOn === likelyOn) return translate(locale, 'forecast.surely', { likely });
  const surely = forecastDay(surelyOn, today);
  return translate(locale, 'forecast.likelySurely', { likely, surely });
}

/** "About a 70% chance", rounded to the nearest five, never 0% or 100% from a sample. */
export function chanceWords(chance: number, locale: Locale = 'en'): string {
  const percent = Math.round((chance * PERCENT) / STEP) * STEP;
  if (percent <= 0) return translate(locale, 'forecast.under');
  if (percent >= PERCENT) return translate(locale, 'forecast.over');
  // English says "an" before the numbers read with a vowel: eighty, eighty-five.
  const key = percent === 80 || percent === 85 ? 'forecast.aboutAn' : 'forecast.about';
  return translate(locale, key, { percent });
}

/** The chance of being done by a release's day: "About a 40% chance by its day, Fri 9 Jan." */
export function releaseChanceLine(forecast: Forecast, locale: Locale = 'en'): string | null {
  if (forecast.chance === null || forecast.by === null) return null;
  return translate(locale, 'forecast.byItsDay', {
    chance: chanceWords(forecast.chance, locale),
    day: forecastDay(forecast.by, forecast.today),
  });
}

/** A cycle's line: the chance its open issues are done by its last day. */
export function cycleChanceLine(forecast: Forecast, locale: Locale = 'en'): string | null {
  const count = forecast.remaining;
  if (forecast.state === 'too_little_history') {
    return translatePlural(locale, 'forecast.cycle.tooLittle', count);
  }
  if (forecast.chance === null || forecast.by === null) return null;
  const vars = {
    chance: chanceWords(forecast.chance, locale),
    day: forecastDay(forecast.by, forecast.today),
  };
  // Short of even odds, when it is likely done is the more useful half.
  if (forecast.chance < LIKELY_SHARE && forecast.likelyOn !== null) {
    return translatePlural(locale, 'forecast.cycle.chanceLikely', count, {
      ...vars,
      likely: forecastDay(forecast.likelyOn, forecast.today),
    });
  }
  return translatePlural(locale, 'forecast.cycle.chance', count, vars);
}

/** The boards counted, as a reader would list them. */
function boardsWords(boards: readonly string[], locale: Locale): string {
  if (boards.length === 1) return boards[0]!;
  if (boards.length === 2) {
    return translate(locale, 'forecast.twoBoards', { first: boards[0]!, second: boards[1]! });
  }
  return translatePlural(locale, 'forecast.boards', boards.length);
}

/** A weekly average said as a person would: "about 3 a week", "under one a week". */
function paceWords(throughput: readonly number[], locale: Locale): string {
  const total = throughput.reduce((sum, n) => sum + n, 0);
  const average = throughput.length > 0 ? total / throughput.length : 0;
  if (average === 0) return translate(locale, 'forecast.pace.none');
  if (average < 1) return translate(locale, 'forecast.pace.underOne');
  return translatePlural(locale, 'forecast.pace', Math.round(average));
}

/** What it rests on: how many weeks, which boards, and the pace. */
export function basisLine(forecast: Forecast, locale: Locale = 'en'): string {
  const { throughput, weeksWithDone, minWeeks, boards } = forecast.history;
  const weeks = translatePlural(locale, 'forecast.weeks', throughput.length);
  if (forecast.state === 'too_little_history') {
    const on =
      boards.length > 0
        ? ` ${translate(locale, 'forecast.onBoards', { boards: boardsWords(boards, locale) })}`
        : '';
    if (weeksWithDone === 0) {
      const when =
        throughput.length > 0
          ? translatePlural(locale, 'forecast.inLast', throughput.length)
          : translate(locale, 'forecast.yet');
      return translate(locale, 'forecast.basis.nothing', { on, when, min: minWeeks });
    }
    return translate(locale, 'forecast.basis.some', {
      on,
      weeks: translatePlural(locale, 'forecast.weeks', weeksWithDone),
      total: throughput.length,
      min: minWeeks,
    });
  }
  return translate(locale, 'forecast.basis', {
    weeks,
    boards: boardsWords(boards, locale),
    pace: paceWords(throughput, locale),
  });
}

/** The method, in two sentences, for "How is this worked out?". */
export function methodLines(
  forecast: Forecast,
  kind: 'release' | 'cycle',
  locale: Locale = 'en',
): string[] {
  const weeks = translatePlural(locale, 'forecast.weeks', forecast.history.throughput.length);
  const by = translate(locale, kind === 'cycle' ? 'forecast.byLastDay' : 'forecast.byDay');
  // Counted as the old English always wrote it, "2,000"; Spanish writes its own.
  const trials = forecast.trials.toLocaleString(locale === 'en' ? 'en-GB' : locale);
  return [
    translate(locale, 'forecast.method.runs', {
      trials,
      weeks,
      open: translatePlural(locale, 'forecast.untilOpen', forecast.remaining),
    }),
    translate(locale, 'forecast.method.share', { by, min: forecast.history.minWeeks }),
  ];
}
