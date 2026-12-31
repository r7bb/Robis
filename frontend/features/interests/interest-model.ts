import type { InterestKind } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { localDay } from '../org-dates/org-date-model.ts';

/**
 * The register of interests' words without React: a kind in words, a day
 * as the page writes it, an entry shortened for a button's name, and the
 * register split into the reader's own line and everyone else's.
 */

const TAGS: Record<Locale, string> = { en: 'en-GB', es: 'es' };

const DAY_FORMAT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
};

/** The most characters of a description a button's name carries. */
const NAME_LENGTH = 60;

/** A kind in words, "Directorship", in the reader's language. */
export function kindWords(kind: InterestKind, locale: Locale = 'en'): string {
  return translate(locale, `interests.kind.${kind}`);
}

/** A calendar day, YYYY-MM-DD, as "1 Apr 2021". */
export function interestDay(day: string, locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(TAGS[locale], DAY_FORMAT).format(new Date(`${day}T00:00:00Z`));
}

/** The reader's own calendar day of a moment, as `interestDay` writes it. */
export function momentDay(at: string, locale: Locale = 'en'): string {
  return interestDay(localDay(new Date(at)), locale);
}

/** A description short enough to name a button by, cut at a word where it can be. */
export function shortDescription(description: string): string {
  const flat = description.replace(/\s+/g, ' ').trim();
  if (flat.length <= NAME_LENGTH) return flat;
  const cut = flat.slice(0, NAME_LENGTH);
  const space = cut.lastIndexOf(' ');
  return `${(space > NAME_LENGTH / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The reader's own line, and everyone else's in the order given (by name). */
export function splitRegister<P extends { userId: string }>(
  people: readonly P[],
  mine: string,
): { me: P | null; others: P[] } {
  return {
    me: people.find((person) => person.userId === mine) ?? null,
    others: people.filter((person) => person.userId !== mine),
  };
}
