import { isLocale, LOCALES, type Locale } from '@robis/shared';

/**
 * The languages Robis speaks (C9), and which one a viewer gets: the one
 * kept on their account when signed in, else the one chosen in this
 * browser, else the first of their browser's languages Robis has, else
 * English. Dates, times and numbers then follow the browser's own regional
 * form within that language (en-US keeps month first, en-GB day first), so
 * choosing English never changes how a date reads to someone who already
 * has it right. The list itself is shared with the server, which keeps the
 * account's choice.
 */

export { isLocale, LOCALES, type Locale };
export const DEFAULT_LOCALE: Locale = 'en';

/** Each language named in itself, as a picker shows it. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', es: 'Español' };

/** The regional form used when the browser names none for the language. */
const FALLBACK_TAG: Record<Locale, string> = { en: 'en-GB', es: 'es-ES' };

const languageOf = (tag: string) => tag.toLowerCase().split('-')[0] ?? '';

/**
 * The language chosen, wherever it is kept: the account's, when signed in
 * and one is kept there (`undefined` while no account is known), else this
 * browser's own choice, else none (follow the browser's languages).
 */
export function chosenLocale(
  account: string | null | undefined,
  stored: string | null,
): Locale | null {
  if (isLocale(account)) return account;
  return isLocale(stored) ? stored : null;
}

/**
 * What this browser should now keep, when the account says otherwise: the
 * account's language if one is kept there and differs, else null (keep
 * what is stored). An account with none never clears a browser's choice.
 */
export function adoptedLocale(account: string | null | undefined, stored: string | null) {
  return isLocale(account) && account !== stored ? account : null;
}

/** The language to show: the chosen one, else the browser's first that Robis has. */
export function resolveLocale(chosen: string | null, browser: readonly string[]): Locale {
  if (isLocale(chosen)) return chosen;
  for (const tag of browser) {
    const language = languageOf(tag);
    if (isLocale(language)) return language;
  }
  return DEFAULT_LOCALE;
}

/**
 * The BCP 47 tag to format with: the browser's own tag for that language
 * when it has one (en-US, es-MX), else the language's fallback.
 */
export function formatTag(locale: Locale, browser: readonly string[]): string {
  const own = browser.find((tag) => languageOf(tag) === locale);
  return own ?? FALLBACK_TAG[locale];
}
