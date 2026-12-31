import { dayAfter } from './seats.ts';

/**
 * Term limits on seats (organization mode), without a database or React:
 * how long one person has held a seat in a row, and the day that run
 * reaches the seat's limit. Robis records the limit and shows where a run
 * meets it; whether an exception is allowed is for the body's own rules.
 *
 * A run in a row is a person's terms on one seat chained so each starts no
 * later than the day after the one before it ends: a gap of a single day
 * breaks it, and days two terms share count once. The limit is reached on
 * the run's first day plus the limit in years (29 February falls to 28
 * February in a year without one); a term that runs on that day or later
 * runs past it.
 */

/** The fewest years in a row a seat's limit may be. */
export const SEAT_LIMIT_YEARS_MIN = 1;
/** The most years in a row a seat's limit may be. */
export const SEAT_LIMIT_YEARS_MAX = 20;

/** A term's days, both included, as calendar days `2026-12-31`. */
export type TermDays = { startsOn: string; endsOn: string };

/**
 * A person's terms on one seat as runs in a row, earliest first: terms that
 * touch (the next starting no later than the day after the last ends) or
 * share days are joined into one run.
 */
export function runsInARow(terms: readonly TermDays[]): TermDays[] {
  const sorted = [...terms].sort(
    (a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn),
  );
  // Built here and returned new: the terms passed in are never changed.
  const runs: TermDays[] = [];
  for (const term of sorted) {
    const last = runs.at(-1);
    if (!last || term.startsOn > dayAfter(last.endsOn)) {
      runs.push({ startsOn: term.startsOn, endsOn: term.endsOn });
      continue;
    }
    const endsOn = term.endsOn > last.endsOn ? term.endsOn : last.endsOn;
    runs[runs.length - 1] = { startsOn: last.startsOn, endsOn };
  }
  return runs;
}

/**
 * The run in a row that holds `term`, from a person's terms on one seat
 * (with or without `term` among them).
 */
export function runOf(terms: readonly TermDays[], term: TermDays): TermDays {
  const runs = runsInARow([...terms, term]);
  return runs.find((run) => run.startsOn <= term.startsOn && term.startsOn <= run.endsOn) ?? term;
}

/** The same date `years` years on; 29 February falls to 28 February in a year without one. */
export function yearsOn(day: string, years: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const lastOfMonth = new Date(Date.UTC(year + years, month, 0)).getUTCDate();
  return new Date(Date.UTC(year + years, month - 1, Math.min(date, lastOfMonth)))
    .toISOString()
    .slice(0, 10);
}

/** The day a run that starts on `runStartsOn` reaches a limit of `limitYears` years. */
export function limitReachedOn(runStartsOn: string, limitYears: number): string {
  return yearsOn(runStartsOn, limitYears);
}

/** Where a term stands against its seat's limit: none when the seat has no limit. */
export type TermLimit = {
  /** The day the holder's run in a row reaches the limit, or null without a limit. */
  limitReachedOn: string | null;
  /** Whether this term runs on or past that day. */
  pastLimit: boolean;
};

/**
 * Where `term` stands against a limit of `limitYears` (null for none),
 * from the same person's terms on the same seat. Its run in a row starts
 * the count; the term itself runs past the limit when it ends on or after
 * the day the run reaches it.
 */
export function termLimit(
  terms: readonly TermDays[],
  term: TermDays,
  limitYears: number | null,
): TermLimit {
  if (limitYears === null) return { limitReachedOn: null, pastLimit: false };
  const reachedOn = limitReachedOn(runOf(terms, term).startsOn, limitYears);
  return { limitReachedOn: reachedOn, pastLimit: term.endsOn >= reachedOn };
}

/**
 * Whether adding `term` would carry its person's run in a row on to or past
 * the day it reaches a limit of `limitYears`: what the API asks before
 * adding a term, unless told to record it anyway.
 */
export function carriesPastLimit(
  terms: readonly TermDays[],
  term: TermDays,
  limitYears: number | null,
): boolean {
  if (limitYears === null) return false;
  const run = runOf(terms, term);
  return run.endsOn >= limitReachedOn(run.startsOn, limitYears);
}
