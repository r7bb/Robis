import { type IssuePriority, type TargetMark, targetSpan } from '@robis/shared';
import { dateFormat } from './i18n/format.ts';
import type { Locale } from './i18n/locales.ts';
import { translate, translatePlural } from './i18n/translate.ts';

/** Made when asked, so it follows the language chosen since the page loaded. */
const whenOf = (by: Date) =>
  dateFormat({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(by);

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** "3h" or "25m": the time left, short enough for a card. */
function shortLeft(ms: number): string {
  if (ms >= HOUR_MS) return `${Math.floor(ms / HOUR_MS)}h`;
  return `${Math.max(1, Math.ceil(ms / MINUTE_MS))}m`;
}

const HOURS_A_DAY = 24;
const DAYS_A_WEEK = 7;
const MOST_WEEKS = 4;

/**
 * The time a target allows, in words: "4 hours", "a day", "2 weeks". In
 * English, word for word what `targetSpan` says; in any other language,
 * the same steps in its own words.
 */
export function spanWords(hours: number, locale: Locale = 'en'): string {
  if (locale === 'en') return targetSpan(hours);
  if (hours < HOURS_A_DAY || hours % HOURS_A_DAY !== 0) {
    return hours === 1
      ? translate(locale, 'target.anHour')
      : translate(locale, 'target.hours', { count: hours });
  }
  const days = hours / HOURS_A_DAY;
  if (days === 1) return translate(locale, 'target.aDay');
  if (days % DAYS_A_WEEK === 0 && days <= MOST_WEEKS * DAYS_A_WEEK) {
    const weeks = days / DAYS_A_WEEK;
    return weeks === 1
      ? translate(locale, 'target.aWeek')
      : translate(locale, 'target.weeks', { count: weeks });
  }
  return translate(locale, 'target.days', { count: days });
}

/**
 * A resolve target's mark in words: "Past target" or "Target in 3h" to see,
 * and the whole of it on hover and read aloud.
 */
export function targetChip(
  mark: TargetMark,
  priority: IssuePriority,
  now: Date = new Date(),
  locale: Locale = 'en',
): { text: string; title: string } {
  const when = whenOf(mark.by);
  const rule = translate(locale, 'target.rule', {
    priority: translate(locale, `target.priority.${priority}`),
    span: spanWords(mark.hours, locale),
  });
  if (mark.state === 'past') {
    return {
      text: translate(locale, 'target.past'),
      title: translate(locale, 'target.pastTitle', { when, rule }),
    };
  }
  return {
    text: translate(locale, 'target.in', { left: shortLeft(mark.by.getTime() - now.getTime()) }),
    title: translate(locale, 'target.resolveBy', { when, rule }),
  };
}

/** The target on the issue page: "Resolve by Fri 9 Jan, 14:00", or how long past it is. */
export function targetLine(by: Date, now: Date = new Date(), locale: Locale = 'en'): string {
  const when = whenOf(by);
  const over = now.getTime() - by.getTime();
  if (over <= 0) return translate(locale, 'target.resolveByLine', { when });
  if (over < HOUR_MS) return translate(locale, 'target.pastJustNow', { when });
  const hours = Math.floor(over / HOUR_MS);
  if (hours < 48) return translatePlural(locale, 'target.pastHours', hours, { when });
  return translate(locale, 'target.pastDays', { when, count: Math.floor(hours / 24) });
}
