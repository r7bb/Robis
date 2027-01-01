/**
 * The words for a request refused as too many (429 rate_limited), from the
 * server's Retry-After: how long to wait, in the reader's language, rather
 * than the server's "Try again shortly" in English. No React here.
 */

import { formatLocale } from './i18n/format.ts';
import type { Locale } from './i18n/locales.ts';
import { translate, translatePlural } from './i18n/translate.ts';

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** Retry-After as whole seconds, or null when it is missing or not a plain count (an HTTP date is not sent here). */
export function retryAfterSeconds(header: string | null): number | null {
  const value = header?.trim() ?? '';
  return /^\d+$/.test(value) ? Number(value) : null;
}

/** "Too many requests. Try again in 9 minutes.", rounded up so the wait is never short. */
export function rateLimitedWords(
  locale: Locale = formatLocale(),
  seconds: number | null = null,
): string {
  if (seconds === null) return translate(locale, 'rateLimit.shortly');
  if (seconds === 0) return translate(locale, 'rateLimit.moment');
  if (seconds < MINUTE) return translatePlural(locale, 'rateLimit.seconds', seconds);
  if (seconds < HOUR)
    return translatePlural(locale, 'rateLimit.minutes', Math.ceil(seconds / MINUTE));
  return translatePlural(locale, 'rateLimit.hours', Math.ceil(seconds / HOUR));
}
