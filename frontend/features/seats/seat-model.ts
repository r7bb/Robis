import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * Seats' words without React (O1): how a seat that owns something is named
 * where the work shows its owner, "Treasurer (Dana)", and the order the
 * Seats page lists them in.
 */

/** A seat as an item's page names it: its name and who holds it today. */
export type OwnerSeat = {
  name: string;
  archived: boolean;
  holderName: string | null;
  holderId: string | null;
};

/**
 * "Treasurer (Dana)": the seat and its holder today. A seat nobody holds
 * says so, an archived one says that, and a holder whose account has gone
 * is a former member, never a blank.
 */
export function seatOwnerLabel(seat: OwnerSeat, locale: Locale = 'en'): string {
  if (seat.archived) return translate(locale, 'seatOwner.archived', { seat: seat.name });
  if (!seat.holderId) return translate(locale, 'seatOwner.vacant', { seat: seat.name });
  return translate(locale, 'seatOwner.held', {
    seat: seat.name,
    name: seat.holderName ?? translate(locale, 'seat.formerMember'),
  });
}

type Listed = {
  id: string;
  name: string;
  archivedAt: unknown;
  position: number;
  createdAt: string;
};

/**
 * Seats in use first, by their place in the list (the order they were
 * added, so a template's come President first, unless an admin moved one);
 * seats in the same place by when they were added, then by name in the
 * reader's language. Then the archived.
 */
export function sortSeats<T extends Listed>(seats: readonly T[], locale: Locale = 'en'): T[] {
  return [...seats].sort(
    (a, b) =>
      Number(a.archivedAt !== null) - Number(b.archivedAt !== null) ||
      a.position - b.position ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
      a.name.localeCompare(b.name, locale, { sensitivity: 'base' }) ||
      a.id.localeCompare(b.id),
  );
}

/** The seats an item may be given to: those in use, in the Seats page's order. */
export function seatsToGive<T extends Listed>(seats: readonly T[], locale: Locale = 'en'): T[] {
  return sortSeats(
    seats.filter((seat) => seat.archivedAt === null),
    locale,
  );
}

const TERM_DAY: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
};
const termDays: Record<Locale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat('en-GB', TERM_DAY),
  es: new Intl.DateTimeFormat('es', TERM_DAY),
};

/** A term's day with its year, "31 Jul 2027": terms run across years. */
export function termDay(day: string, locale: Locale = 'en'): string {
  return termDays[locale].format(new Date(`${day}T00:00:00Z`));
}

/** A term's days, "1 Aug 2026 to 31 Jul 2027". */
export function termRange(term: { startsOn: string; endsOn: string }, locale: Locale = 'en') {
  return translate(locale, 'seat.termRange', {
    from: termDay(term.startsOn, locale),
    to: termDay(term.endsOn, locale),
  });
}

const LIMIT_DAY: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
};
const limitDays: Record<Locale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat('en-GB', LIMIT_DAY),
  es: new Intl.DateTimeFormat('es', LIMIT_DAY),
};

/** A term held now or to come, as the API serves it against its seat's limit. */
type LimitedTerm = { limitReachedOn: string | null; pastLimit: boolean };

/** The line a term shows about its seat's limit, and its tone. */
export type LimitLine = { tone: 'quiet' | 'warning'; text: string };

/**
 * What a term says about its seat's limit of years in a row: the day its
 * holder's run reaches it, quietly ("Reaches the 6 year limit on 30 June
 * 2028"), or, in a warning tone, that this term runs past it. Nothing on a
 * seat without a limit, or for a term already over.
 */
export function limitLine(
  term: LimitedTerm,
  limitYears: number | null,
  locale: Locale = 'en',
): LimitLine | null {
  if (limitYears === null || term.limitReachedOn === null) return null;
  if (term.pastLimit) {
    return {
      tone: 'warning',
      text: translatePlural(locale, 'seat.limit.past', limitYears),
    };
  }
  return {
    tone: 'quiet',
    text: translatePlural(locale, 'seat.limit.reaches', limitYears, {
      date: limitDays[locale].format(new Date(`${term.limitReachedOn}T00:00:00Z`)),
    }),
  };
}
