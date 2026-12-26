import { evenPace } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/** Days in a cycle, both ends counted. */
export function cycleLength(startsOn: string, endsOn: string): number {
  return (
    Math.round(
      (Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) / 86_400_000,
    ) + 1
  );
}

/**
 * An even pace's count, said as a person would: whole, or to one place.
 * English keeps its plain digits; another language writes its own mark.
 */
function said(n: number, locale: Locale): string {
  if (locale === 'en') return Number.isInteger(n) ? String(n) : n.toFixed(1);
  const places = Number.isInteger(n) ? 0 : 1;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  }).format(n);
}

/** "5 planned", agreeing with its count where the language needs it. */
function plannedWords(planned: number, locale: Locale = 'en'): string {
  return translatePlural(locale, 'burnUp.planned', planned);
}

/**
 * The chart in a sentence, for its accessible name and its caption:
 * "3 of 8 done after day 5 of 14; an even pace would have 2.9".
 */
export function burnUpLine(
  done: readonly number[],
  planned: number,
  days: number,
  locale: Locale = 'en',
): string {
  if (done.length === 0) {
    return translate(locale, 'burnUp.soon', {
      planned: plannedWords(planned, locale),
      days: translatePlural(locale, 'burnUp.days', days),
    });
  }
  const day = done.length;
  const pace = evenPace(planned, days)[day - 1] ?? planned;
  const now = done[day - 1] ?? 0;
  return translatePlural(locale, 'burnUp.line', planned, {
    done: now,
    day,
    days,
    pace: said(pace, locale),
  });
}

/** One day under the chart, read aloud: "Mon 7 Dec: 3 done of 8 planned". */
export function burnUpDay(
  dayName: string,
  done: number,
  planned: number,
  locale: Locale = 'en',
): string {
  return translate(locale, 'burnUp.day', {
    day: dayName,
    done: translatePlural(locale, 'burnUp.done', done),
    planned: plannedWords(planned, locale),
  });
}

/** Whether work was added after the first day, so the planned line is worth drawing. */
export function scopeGrew(scope: readonly number[]): boolean {
  return scope.length > 0 && (scope.at(-1) ?? 0) > (scope[0] ?? 0);
}
