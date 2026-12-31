import { TIME_POLL_OPTIONS_MAX, TIME_POLL_OPTIONS_MIN } from '@robis/shared';
import { toLocalInputValue } from '../../../lib/time.ts';

/**
 * The candidate times being typed into a new poll: a date and a time each,
 * in the maker's own zone, and what stops them being offered.
 */

export type CandidateRow = { key: number; date: string; time: string };

/** Why the times cannot be offered yet, if anything. */
export type CandidateProblem = 'incomplete' | 'tooFew' | 'tooMany' | 'past' | 'twice';

/** The hour new candidate times start at: a working morning. */
const FIRST_HOUR = 10;

/** The instant a row names in the maker's zone; null while its date or time is missing or wrong. */
export function candidateInstant(row: Pick<CandidateRow, 'date' | 'time'>): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !/^\d{2}:\d{2}$/.test(row.time)) return null;
  const at = new Date(`${row.date}T${row.time}`);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** A row for the day `days` after `from`, at its time of day, in the maker's zone. */
function rowAfter(from: Date, days: number, key: number): CandidateRow {
  const at = new Date(from);
  at.setDate(at.getDate() + days);
  const [date, time] = toLocalInputValue(at).split('T');
  return { key, date: date!, time: time! };
}

/** Mid morning on the day of `now`, where new candidate times start from. */
function morningOf(now: Date): Date {
  const at = new Date(now);
  at.setHours(FIRST_HOUR, 0, 0, 0);
  return at;
}

/** The rows a new poll opens with: tomorrow and the day after, mid morning. */
export function firstCandidates(now: Date): CandidateRow[] {
  return [rowAfter(morningOf(now), 1, 0), rowAfter(morningOf(now), 2, 1)];
}

/** One more row: the day after the last one, at its time; with none to go by, a morning after those. */
export function nextCandidate(rows: readonly CandidateRow[], now: Date): CandidateRow {
  const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
  const last = rows.at(-1);
  const at = last ? candidateInstant(last) : null;
  return at ? rowAfter(at, 1, key) : rowAfter(morningOf(now), rows.length + 1, key);
}

/** What stops these rows being offered, first things first; null when they may be. */
export function candidateProblem(
  rows: readonly CandidateRow[],
  now: Date,
): CandidateProblem | null {
  const times = rows.map(candidateInstant);
  if (times.some((time) => time === null)) return 'incomplete';
  if (rows.length < TIME_POLL_OPTIONS_MIN) return 'tooFew';
  if (rows.length > TIME_POLL_OPTIONS_MAX) return 'tooMany';
  const instants = times.map((time) => time!.getTime());
  if (instants.some((time) => time <= now.getTime())) return 'past';
  if (new Set(instants).size !== instants.length) return 'twice';
  return null;
}

/** The rows as the instants the server takes, in order given. */
export function candidateTimes(rows: readonly CandidateRow[]): string[] {
  return rows.flatMap((row) => {
    const at = candidateInstant(row);
    return at ? [at.toISOString()] : [];
  });
}

/** How many of the people asked have answered any time. */
export function answeredCount(people: readonly { answered: boolean }[]): number {
  return people.filter((person) => person.answered).length;
}
