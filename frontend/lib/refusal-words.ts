/**
 * Words the client gives a refusal itself, in the reader's language, where
 * the server's are English: how long to wait after too many requests (from
 * Retry-After), the refusals anyone may meet (not signed in, not allowed,
 * not found, a clash, a failure on the server), and a route's own refusals
 * the app keeps words for. No React here.
 */

import { checkWords } from './check-words.ts';
import { formatLocale } from './i18n/format.ts';
import { DEFAULT_LOCALE, type Locale } from './i18n/locales.ts';
import { en, type MessageKey } from './i18n/messages/en.ts';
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

/** The server's generic refusals, each with the same words in the app's tables. */
const GENERIC: Readonly<Record<string, MessageKey>> = {
  unauthorized: 'refusal.unauthorized',
  forbidden: 'refusal.forbidden',
  not_found: 'refusal.notFound',
  try_again: 'refusal.tryAgain',
  internal_error: 'refusal.internal',
  rate_limited: 'rateLimit.shortly',
};

/** A code with words of its own in the app's tables (checked against the server's by a test). */
function ownCodeKey(code: string): MessageKey | null {
  const key = `refusal.code.${code}`;
  return Object.hasOwn(en, key) ? (key as MessageKey) : null;
}

/** A proxy in front answers these while Robis restarts or is down. */
const NOT_ANSWERING = new Set([502, 503, 504]);

/** Robis could not be reached at all: offline, or the connection failed. */
export function unreachableWords(locale: Locale = formatLocale()): string {
  return translate(locale, 'refusal.unreachable');
}

/** An answer with none of the server's words, such as a proxy's error page. */
export function wordlessWords(status: number, locale: Locale = formatLocale()): string {
  return translate(locale, NOT_ANSWERING.has(status) ? 'refusal.noAnswer' : 'refusal.internal');
}

const SAID = 'refusal.said.';

/** The server's words as a whole-message pattern, each `{name}` standing for a part that changes. */
function saidPattern(words: string): RegExp {
  const source = words
    .split(/\{(\w+)\}/)
    .map((part, index) =>
      index % 2 === 1 ? `(?<${part}>.+?)` : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  return new RegExp(`^${source}$`);
}

/**
 * A refusal whose words change with what was refused (a limit, a name):
 * the first of the code's patterns (`refusal.said.<code>.<which>`) that the
 * server's words fit, in the reader's language with the changing parts
 * carried across.
 */
function saidWords(locale: Locale, code: string, message: string): string | null {
  const prefix = `${SAID}${code}.`;
  for (const key of Object.keys(en) as MessageKey[]) {
    if (!key.startsWith(prefix)) continue;
    const match = saidPattern(en[key]).exec(message);
    if (match) return translate(locale, key, match.groups);
  }
  return null;
}

/**
 * A refusal in the reader's language, or null to keep the server's words:
 * always for English, which the server writes and where its words name the
 * thing ("Meeting not found"), and for words the app does not know. Words
 * that change with what was refused are matched against the code's
 * patterns first; then a generic refusal has the same words everywhere, and
 * a code of its own has the one sentence the server always sends with it
 * (`refusal.code.<code>`).
 */
export function genericRefusalWords(
  locale: Locale,
  code: string,
  message: unknown = null,
): string | null {
  if (locale === DEFAULT_LOCALE) return null;
  if (code === 'validation_failed') {
    return typeof message === 'string' ? checkWords(locale, message) : null;
  }
  const said = typeof message === 'string' ? saidWords(locale, code, message) : null;
  if (said) return said;
  const key = (Object.hasOwn(GENERIC, code) ? GENERIC[code] : undefined) ?? ownCodeKey(code);
  return key ? translate(locale, key) : null;
}
