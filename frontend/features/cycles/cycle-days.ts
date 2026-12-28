import { dayLine } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

const DAY_MS = 86_400_000;

/** A calendar day moved on by `days`: "2026-11-24" and 3 is "2026-11-27". */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `today` to `endsOn`; 0 on the last day. */
function daysLeft(today: string, endsOn: string): number {
  return Math.round(
    (Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS,
  );
}

/** "ends today", "1 day left", "5 days left". */
export function daysLeftLine(today: string, endsOn: string, locale: Locale = 'en'): string {
  const left = daysLeft(today, endsOn);
  if (left <= 0) return translate(locale, 'cycle.endsToday');
  return translatePlural(locale, 'cycle.daysLeft', left);
}

/** Kept with automatic cycles, which start from it too. */
export { firstFreeDay } from '@robis/shared';

/** " · 3 added mid-cycle", or nothing when no work was added after its first day. */
export function addedLine(added: number, locale: Locale = 'en'): string {
  return added > 0 ? translatePlural(locale, 'cycle.added', added) : '';
}

const ORDINAL_ENDS = ['th', 'st', 'nd', 'rd'];

/** "2nd", "11th", "21st". */
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (ORDINAL_ENDS[n % 10] ?? 'th')}`;
}

/**
 * "3rd cycle" ("3.º ciclo") on the card of an unfinished issue carried on
 * from earlier cycles; nothing in its first cycle, or once finished.
 */
export function carriedChip(
  carriedOver: number,
  finished: boolean,
  locale: Locale = 'en',
): string | null {
  if (carriedOver <= 0 || finished) return null;
  const nth = locale === 'en' ? ordinal(carriedOver + 1) : `${carriedOver + 1}.º`;
  return translate(locale, 'board.carried', { nth });
}

type Span = { name: string; startsOn: string; endsOn: string };

/** The cycles sharing any day with `startsOn`..`endsOn`, both ends included. */
export function overlapping<T extends Span>(
  cycles: readonly T[],
  startsOn: string,
  endsOn: string,
): T[] {
  return cycles.filter((cycle) => cycle.startsOn <= endsOn && startsOn <= cycle.endsOn);
}

/** "Shares days with Two (Mon 23 Nov to Sun 6 Dec): … choose other days.", or null. */
export function overlapLine(found: readonly Span[], locale: Locale = 'en'): string | null {
  if (found.length === 0) return null;
  const named = found
    .map((cycle) =>
      translate(locale, 'cycle.span', {
        name: cycle.name,
        from: dayLine(cycle.startsOn),
        to: dayLine(cycle.endsOn),
      }),
    )
    .join(translate(locale, 'cycle.spanAnd'));
  return translate(locale, 'cycle.overlap', { named });
}

/** The cycle that ended last before `today`, to look back on; null when none has ended. */
export function lastEnded<T extends { endsOn: string }>(
  cycles: readonly T[],
  today: string,
): T | null {
  return cycles
    .filter((cycle) => cycle.endsOn < today)
    .reduce<T | null>((last, cycle) => (!last || cycle.endsOn > last.endsOn ? cycle : last), null);
}
