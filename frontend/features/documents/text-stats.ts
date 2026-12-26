import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * How long a document is, in the words people use: its word count and
 * about how long it takes to read, in the viewer's language. No React
 * here, so it is tested alone.
 */

/** Words a minute, for an estimate of reading time: a common silent-reading pace. */
const WORDS_PER_MINUTE = 230;

/** Words: runs of characters between spaces, in any script. */
export function wordCount(text: string): number {
  return text.match(/\S+/gu)?.length ?? 0;
}

/** "No words yet", "1 word", or "1,234 words · about 6 minutes to read". */
export function textStats(text: string, locale: Locale = 'en'): string {
  const words = wordCount(text);
  if (words === 0) return translate(locale, 'doc.noWords');
  // Read at call time, so a change of language changes how the count is grouped.
  const numbers = (n: number) => new Intl.NumberFormat(locale).format(n);
  const count = translatePlural(locale, 'doc.words', words, undefined, numbers);
  if (words < WORDS_PER_MINUTE) return translate(locale, 'doc.underMinute', { words: count });
  const minutes = Math.round(words / WORDS_PER_MINUTE);
  return translatePlural(locale, 'doc.minutes', minutes, { words: count }, numbers);
}
