import { addDays, instantOf, type Wall, wallOf } from './calendar.ts';

/**
 * Search filters typed in the box, as Slack and Linear have them:
 * `deploy from:@ana in:#ops is:open after:2026-12-01`. Read here, by the
 * page (for its chips) and by the API (to narrow the search) alike; the
 * words left over are searched as they always were.
 *
 * Nothing is an error. A filter it does not know, a value that cannot be
 * one (`is:closed`, `before:2026-02-30`), a filter inside a quoted phrase
 * or after a minus, and every filter past the first SEARCH_FILTERS_MAX,
 * stays a word. The API then treats a name that matches no one the same way.
 */

export const SEARCH_FILTER_KINDS = [
  'from',
  'assignee',
  'in',
  'on',
  'is',
  'before',
  'after',
  'during',
] as const;
export type SearchFilterKind = (typeof SEARCH_FILTER_KINDS)[number];

/** The most filters one query is read for; any after stay words. */
export const SEARCH_FILTERS_MAX = 10;

export const SEARCH_IS_VALUES = ['open', 'done'] as const;
export const SEARCH_DURING_VALUES = ['today', 'week', 'month'] as const;

/**
 * One filter read from the query. `value` is as the API compares it: a
 * username or `me` lowercased, a room name lowercased, a board key in
 * capitals, a day as YYYY-MM-DD. `start` and `end` are where `raw` was typed.
 */
export type SearchFilter = {
  kind: SearchFilterKind;
  value: string;
  raw: string;
  start: number;
  end: number;
};

export type ParsedSearch = { text: string; filters: SearchFilter[] };

/** Longer than any filter can be (`assignee:@` and a 30 letter name); longer words are not looked at. */
const TOKEN_MAX = 64;
const FILTER = /^([a-z]+):(.+)$/i;
/** As usernames are: 3 to 30 letters, digits, dots or underscores, a letter or digit at each end. */
const PERSON = /^@?([a-z0-9][a-z0-9._]{1,28}[a-z0-9]|me)$/i;
/** As room names are kept: lowercase letters, digits and hyphens. */
const ROOM = /^#?([a-z0-9][a-z0-9-]{0,47})$/i;
/** As board keys are: a letter, then up to five letters or digits. */
const BOARD = /^([a-z][a-z0-9]{1,5})$/i;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function isKind(name: string): name is SearchFilterKind {
  return (SEARCH_FILTER_KINDS as readonly string[]).includes(name);
}

/** A real calendar day as YYYY-MM-DD, or null. */
/**
 * The years a date filter may name. Work in Robis is never older or much
 * newer, and a day past 9999 would be a date the database cannot read.
 */
const FIRST_YEAR = 1970;
const LAST_YEAR = 2100;

function calendarDay(value: string): string | null {
  const match = DAY.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < FIRST_YEAR || year > LAST_YEAR) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? value : null;
}

function oneOf(value: string, allowed: readonly string[]): string | null {
  const lower = value.toLowerCase();
  return allowed.includes(lower) ? lower : null;
}

/** The value a filter compares, or null when what was typed cannot be one. */
function filterValue(kind: SearchFilterKind, value: string): string | null {
  switch (kind) {
    case 'from':
    case 'assignee':
      return PERSON.exec(value)?.[1]?.toLowerCase() ?? null;
    case 'in':
      return ROOM.exec(value)?.[1]?.toLowerCase() ?? null;
    case 'on':
      return BOARD.exec(value)?.[1]?.toUpperCase() ?? null;
    case 'is':
      return oneOf(value, SEARCH_IS_VALUES);
    case 'before':
    case 'after':
      return calendarDay(value);
    case 'during':
      return oneOf(value, SEARCH_DURING_VALUES);
  }
}

/** One word as a filter, or null when it is a word to search. */
function readFilter(word: string, start: number): SearchFilter | null {
  if (word.length > TOKEN_MAX) return null;
  const match = FILTER.exec(word);
  const name = match?.[1]?.toLowerCase();
  if (!match || !name || !isKind(name)) return null;
  const value = filterValue(name, match[2]!);
  return value === null ? null : { kind: name, value, raw: word, start, end: start + word.length };
}

/**
 * Read the filters out of a query. One pass over its words; a quote opens
 * or closes a phrase wherever it falls, and nothing inside one is a filter.
 */
export function parseSearchQuery(query: string): ParsedSearch {
  const filters: SearchFilter[] = [];
  let quoted = false;
  for (const match of query.matchAll(/\S+/g)) {
    const word = match[0];
    const quotes = word.split('"').length - 1;
    if (!quoted && quotes === 0 && filters.length < SEARCH_FILTERS_MAX) {
      const filter = readFilter(word, match.index);
      if (filter) filters.push(filter);
    }
    if (quotes % 2 === 1) quoted = !quoted;
  }
  return { text: withoutSearchFilters(query, filters), filters };
}

/** The query with these filters' words taken out, every other character kept as typed. */
export function withoutSearchFilters(query: string, filters: readonly SearchFilter[]): string {
  const ordered = [...filters].sort((a, b) => a.start - b.start);
  let kept = '';
  let at = 0;
  for (const filter of ordered) {
    kept += query.slice(at, filter.start);
    at = filter.end;
  }
  return kept + query.slice(at);
}

/** The query without one filter and a space beside it: what a chip's × leaves in the box. */
export function dropSearchFilter(query: string, filter: SearchFilter): string {
  // A filter is a whole word: space or the query's edge is on each side of it.
  const before = query.slice(0, filter.start);
  const after = query.slice(filter.end);
  if (before.trim() === '') return after.trimStart();
  if (after === '') return before.trimEnd();
  return before + after.slice(1);
}

/** A day's start on the clock in `zone`. */
function dayStart(wall: Pick<Wall, 'year' | 'month' | 'day'>, zone: string): Date {
  return instantOf({ ...wall, hour: 0, minute: 0 }, zone);
}

/** The days `during:` means, as a wall date in `zone`: the first, and the one after the last. */
function duringDays(value: string, now: Date, zone: string): [Wall, Wall] {
  const today = { ...wallOf(now, zone), hour: 0, minute: 0 };
  if (value === 'today') return [today, addDays(today, 1)];
  if (value === 'week') {
    // Weeks start on Monday.
    const weekday = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay();
    const monday = addDays(today, -((weekday + 6) % 7));
    return [monday, addDays(monday, 7)];
  }
  const first = { ...today, day: 1 };
  const next =
    today.month === 12
      ? { ...first, year: today.year + 1, month: 1 }
      : { ...first, month: today.month + 1 };
  return [first, next];
}

function dayOf(value: string): Wall {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  return { year, month, day, hour: 0, minute: 0 };
}

/**
 * When something was made, as the date filters narrow it, on the clock in
 * `zone`: from (inclusive) and until (exclusive), null for no bound. As
 * Slack has them, `before:` a day is before it starts and `after:` a day is
 * from the next one; several narrow to where they all hold.
 */
export function searchCreatedRange(
  filters: readonly SearchFilter[],
  now: Date,
  zone: string,
): { from: Date | null; until: Date | null } {
  let from: Date | null = null;
  let until: Date | null = null;
  const later = (a: Date | null, b: Date) => (a && a > b ? a : b);
  const sooner = (a: Date | null, b: Date) => (a && a < b ? a : b);
  for (const filter of filters) {
    if (filter.kind === 'before') until = sooner(until, dayStart(dayOf(filter.value), zone));
    if (filter.kind === 'after') {
      from = later(from, dayStart(addDays(dayOf(filter.value), 1), zone));
    }
    if (filter.kind === 'during') {
      const [first, next] = duringDays(filter.value, now, zone);
      from = later(from, dayStart(first, zone));
      until = sooner(until, dayStart(next, zone));
    }
  }
  return { from, until };
}
