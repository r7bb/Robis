import type { OrgDateRule } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * The organization calendar's words without React (O7): a rule as a
 * sentence ("First Monday of September"), how far off a date is on
 * someone's day, and the browser's own calendar day to ask about.
 */

const TAGS: Record<Locale, string> = { en: 'en-GB', es: 'es' };

/** A month's name, "September", in the reader's language. */
export function monthName(month: number, locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(TAGS[locale], { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2001, month - 1, 1)),
  );
}

/** A weekday's name, 0 Sunday to 6 Saturday: 7 January 2001 was a Sunday. */
export function weekdayName(weekday: number, locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(TAGS[locale], { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2001, 0, 7 + weekday)),
  );
}

const NTH_KEYS: Record<number, MessageKey> = {
  1: 'orgDates.nth.1',
  2: 'orgDates.nth.2',
  3: 'orgDates.nth.3',
  4: 'orgDates.nth.4',
  [-1]: 'orgDates.nth.last',
};

/** Which one, in words: "first", "last". */
export function nthWord(nth: number, locale: Locale = 'en'): string {
  return translate(locale, NTH_KEYS[nth] ?? 'orgDates.nth.1');
}

const capitalised = (text: string, locale: Locale) =>
  text.charAt(0).toLocaleUpperCase(TAGS[locale]) + text.slice(1);

/** A rule as a sentence: "15 March", "First Monday of September", "Last weekday of March". */
export function ruleWords(rule: OrgDateRule, locale: Locale = 'en'): string {
  const month = monthName(rule.month, locale);
  switch (rule.kind) {
    case 'fixed':
      return translate(locale, 'orgDates.rule.fixed', { day: rule.day, month });
    case 'weekday':
      return capitalised(
        translate(locale, 'orgDates.rule.weekday', {
          nth: nthWord(rule.nth, locale),
          weekday: weekdayName(rule.weekday, locale),
          month,
        }),
        locale,
      );
    case 'workday':
      return capitalised(
        translate(locale, 'orgDates.rule.workday', { nth: nthWord(rule.nth, locale), month }),
        locale,
      );
  }
}

/** How far off a date is on someone's day: "Today", "Tomorrow", "In 5 days". */
export function daysAwayWords(daysAway: number, locale: Locale = 'en'): string {
  if (daysAway <= 0) return translate(locale, 'orgDates.day.today');
  if (daysAway === 1) return translate(locale, 'orgDates.day.tomorrow');
  return translatePlural(locale, 'orgDates.day.in', daysAway);
}

const DAY_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
};

/** A date's day with its weekday and year, "Mon 6 Sept 2027". */
export function orgDay(day: string, locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(TAGS[locale], DAY_FORMAT).format(new Date(`${day}T00:00:00Z`));
}

/** The browser's own calendar day, YYYY-MM-DD: where the person's day is. */
export function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
