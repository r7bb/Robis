import type { Locale } from './i18n/locales.ts';
import { en, type MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';

/**
 * A role as people read it: "Member", not the stored "MEMBER". Shown in
 * role pickers and badges, where the capitals read as shouting. A role the
 * message files name is said in the reader's language; any other is
 * written out from its stored name, as English always was.
 */
export function roleLabel(role: string, locale: Locale = 'en'): string {
  const key = `role.${role}`;
  if (key in en) return translate(locale, key as MessageKey);
  const words = role.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
