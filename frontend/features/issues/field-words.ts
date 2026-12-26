import { type BoardFieldLike, fieldValueWords } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * A field's value in words, as a card or a table cell shows it: a choice
 * by its name, a day as the reader writes one, a person by today's name, a
 * tick as "Yes", a link by where it goes. Null for no value. No React here,
 * so it is tested on its own.
 */
export function fieldValueText(
  field: BoardFieldLike,
  value: unknown,
  names: ReadonlyMap<string, string>,
  locale: Locale = 'en',
): string | null {
  if (value === undefined || value === null) return null;
  switch (field.kind) {
    case 'person':
      return typeof value === 'string'
        ? (names.get(value) ?? translate(locale, 'fields.personGone'))
        : null;
    case 'checkbox':
      return value === true ? translate(locale, 'fields.yes') : null;
    case 'text':
      return typeof value === 'string' ? value : null;
    case 'url':
      return typeof value === 'string' ? linkPlace(value) : null;
    case 'date':
      return typeof value === 'string' ? dayText(value, locale) : null;
    default:
      return fieldValueWords(field, value);
  }
}

/** Where a link goes, as its site's name: `example.com`. */
export function linkPlace(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** A day as the reader writes one: "26 Dec 2026", "26 dic 2026". */
function dayText(day: string, locale: Locale): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale === 'es' ? 'es' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
