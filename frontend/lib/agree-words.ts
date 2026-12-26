import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * The age and terms question, asked on sign-up and when the terms change,
 * as the words around its two links. One sentence in the message files, so
 * each language puts the links where its grammar wants them; the links
 * themselves always go to the same terms and privacy pages.
 */
export type AgreeWords = {
  before: string;
  terms: string;
  between: string;
  privacy: string;
  after: string;
};

export function agreeWords(age: number, locale: Locale = 'en'): AgreeWords {
  const sentence = translate(locale, 'legal.agree', { age: String(age) });
  const [before = '', rest = ''] = sentence.split('{terms}');
  const [between = '', after = ''] = rest.split('{privacy}');
  return {
    before,
    terms: translate(locale, 'legal.terms'),
    between,
    privacy: translate(locale, 'legal.privacy'),
    after,
  };
}
