import { LOCALES, type Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';

/**
 * The lines of a ? list (the calendar's keys, an issue's, the inbox's): what
 * a key does, in each language, and the keys as drawn. No React here.
 */

/** One line of the list as shown: what it does, then its keys. */
export type KeyLine = { does: string; keys: readonly string[] };

/** One line as written: what it does by its message key, then its keys. */
type KeyRow = { word: MessageKey; keys: readonly string[] };

/**
 * A table of keys in each language, built once, so asking twice in one
 * language gives the very same list. English when no language is named.
 */
export function keyLines(rows: readonly KeyRow[]): (locale?: Locale) => readonly KeyLine[] {
  const build = (locale: Locale): readonly KeyLine[] =>
    rows.map((row) => ({ does: translate(locale, row.word), keys: row.keys }));
  const built = new Map(LOCALES.map((locale) => [locale, build(locale)]));
  return (locale = 'en') => built.get(locale) ?? build(locale);
}

/** Keycaps whose names a keyboard in another language prints differently. */
const CAPS: Readonly<Record<string, MessageKey>> = {
  Enter: 'keys.cap.Enter',
  Shift: 'keys.cap.Shift',
  Delete: 'keys.cap.Delete',
};

/** A key as its cap is printed in the reader's language: Shift is Mayús in Spanish. */
export function keyCap(key: string, locale: Locale = 'en'): string {
  const word = CAPS[key];
  return word ? translate(locale, word) : key;
}
