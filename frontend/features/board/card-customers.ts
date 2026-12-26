import type { Locale } from '../../lib/i18n/locales.ts';
import { translatePlural } from '../../lib/i18n/translate.ts';

/** What a card's customers chip says: the short words shown, and the sentence read aloud. */
type CustomerChip = { text: string; sentence: string };

/** How many customers asked for an issue, in words for its card; nothing with none. */
export function customerChip(count: number, locale: Locale = 'en'): CustomerChip | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  return {
    text: translatePlural(locale, 'board.customers', count),
    sentence: translatePlural(locale, 'board.customersSaid', count),
  };
}
