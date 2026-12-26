import type { RepeatCadence } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * How a board's repeats are said, in the chosen language: how often, which
 * day, at what hour and on whose clock. Pure, so every line is tested
 * without a browser.
 */

export type Schedule = {
  cadence: RepeatCadence;
  weekday: number | null;
  monthDay: number | null;
  hour: number;
};

/** A Sunday, the first day of the week as a repeat counts them. */
const A_SUNDAY = Date.UTC(2026, 0, 4);
const DAY_MS = 86_400_000;
const LOCALE_TAG: Record<Locale, string> = { en: 'en-GB', es: 'es' };

/** "Every week", "Cada semana". */
export function cadenceName(cadence: RepeatCadence, locale: Locale = 'en'): string {
  return translate(locale, `repeats.cadence.${cadence}`);
}

/** Day `index` of the week, from Sunday at 0: "Monday", "lunes". */
export function weekdayName(index: number, locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(A_SUNDAY + index * DAY_MS),
  );
}

/** A day of the month as the language counts it: "1st", "22nd" in English, "1" in Spanish. */
export function monthDayName(day: number, locale: Locale = 'en'): string {
  const rule = new Intl.PluralRules(LOCALE_TAG[locale], { type: 'ordinal' }).select(day);
  const form = rule === 'one' || rule === 'two' || rule === 'few' ? rule : 'other';
  return translate(locale, `repeats.ordinal.${form}`, { count: String(day) });
}

/** "09:00", the hour on a 24-hour clock. */
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** "at 09:00", as the hour picker offers it. */
export function atHour(hour: number, locale: Locale = 'en'): string {
  return translate(locale, 'repeats.atHour', { hour: clock(hour) });
}

/** "Every week on Monday at 09:00": "Every Monday at 09:00". */
export function scheduleLine(repeat: Schedule, locale: Locale = 'en'): string {
  const hour = clock(repeat.hour);
  if (repeat.cadence === 'weekly' && repeat.weekday !== null) {
    return translate(locale, 'repeats.line.weekly', {
      weekday: weekdayName(repeat.weekday, locale),
      hour,
    });
  }
  if (repeat.cadence === 'monthly' && repeat.monthDay !== null) {
    return translate(locale, 'repeats.line.monthly', {
      day: monthDayName(repeat.monthDay, locale),
      hour,
    });
  }
  return translate(locale, 'repeats.line.other', {
    cadence: cadenceName(repeat.cadence, locale),
    hour,
  });
}

/** ", London time", when the repeat keeps a clock other than the viewer's own (`here`). */
export function zoneNote(zone: string, here: string, locale: Locale = 'en'): string {
  if (zone === here) return '';
  const city = zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone;
  return translate(locale, 'repeats.zone', { city });
}
