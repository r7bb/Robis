import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import type { Copied } from '../../lib/use-copy.ts';

/** What Y (the link) or Shift-Y (the branch name) on a card copied. */
export type CopiedWhat = 'link' | 'branch';

/** What the note after copying from a card says, or nothing once it has gone. */
export function copiedWords(
  said: Copied,
  what: CopiedWhat,
  key: string,
  locale: Locale,
): string | null {
  if (said === 'copied') {
    return translate(locale, what === 'link' ? 'card.linkCopiedKey' : 'card.branchCopiedKey', {
      key,
    });
  }
  if (said === 'failed') return translate(locale, 'copy.failed');
  return null;
}
