import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import type { Copied } from '../../lib/use-copy.ts';

/** What the note after Y on a card says, or nothing once it has gone. */
export function copiedWords(said: Copied, key: string, locale: Locale): string | null {
  if (said === 'copied') return translate(locale, 'card.linkCopiedKey', { key });
  if (said === 'failed') return translate(locale, 'copy.failed');
  return null;
}
