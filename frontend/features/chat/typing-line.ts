import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/** "Sam is typing…", "Sam and Alex are typing…", "Several people are typing…". */
export function typingLine(names: readonly string[], locale: Locale = 'en'): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return translate(locale, 'chat.typingOne', { name: names[0] ?? '' });
  if (names.length === 2) {
    return translate(locale, 'chat.typingTwo', { first: names[0] ?? '', second: names[1] ?? '' });
  }
  return translate(locale, 'chat.typingMany');
}
