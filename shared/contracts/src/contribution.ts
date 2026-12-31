import { shiftDay } from './auto-cycles.ts';
import { instantOf } from './calendar.ts';
import { can, type Role } from './rbac.ts';

/**
 * Contribution records (Milestone C): what one person did in a workspace
 * over a period, worked out from the audit trail and the tables Robis
 * already keeps, and never stored as a judgement.
 *
 * Counts, not scores: each category is its own count with the events
 * behind it, and nothing adds them up, weighs them or ranks people by them.
 * Glue work (reviews, unblocking, answers, decisions, meeting notes) has
 * categories of its own, so keeping a team moving shows as much as closing
 * issues does.
 */

/** Every category, in the order the record shows them. */
export const CONTRIBUTION_CATEGORIES = [
  'finished',
  'filed',
  'reviews',
  'unblocked',
  'documents',
  'decisions',
  'answers',
  'meetings',
  'meetingNotes',
  'time',
] as const;
export type ContributionCategory = (typeof CONTRIBUTION_CATEGORIES)[number];

/**
 * The ten rule, as Insights has it: below this many events a category
 * gives the list itself, not a figure, as a count of four reads as more
 * than it is.
 */
export const CONTRIBUTION_MIN_COUNT = 10;

/** The most events one category carries; past this the record says there are more. */
export const CONTRIBUTION_ITEMS_MAX = 100;

/** The longest period one record covers, in days. */
export const CONTRIBUTION_PERIOD_DAYS_MAX = 366;

/** The period a record covers when none is asked for, in days up to today. */
export const CONTRIBUTION_DEFAULT_DAYS = 30;

/**
 * The audit actions that count as a decision someone proposed or made.
 * Decisions are built alongside this record; the names are lined up with
 * theirs when the two meet. An empty list gives an empty category.
 */
export const CONTRIBUTION_DECISION_ACTIONS: readonly string[] = [
  'decision.proposed',
  'decision.decided',
];

/** Who is asking for a record. */
export type ContributionViewer = { role: Role; userId: string };

/**
 * Whether `viewer` may read `subjectId`'s record: their own with
 * `contribution:read_own`, anyone else's with `contribution:read_team`.
 * The one place the question is answered.
 */
export function mayReadContribution(viewer: ContributionViewer, subjectId: string): boolean {
  if (viewer.userId === subjectId) return can(viewer.role, 'contribution:read_own');
  return can(viewer.role, 'contribution:read_team');
}

/**
 * One category's count where its events are not listed: the ten rule kept,
 * so below ten there is no figure. None and nine read the same: fewer than
 * ten, with no word of whether there were any.
 */
export function tenRuledCount(events: number): { count: number | null; fewerThanTen: boolean } {
  return events >= CONTRIBUTION_MIN_COUNT
    ? { count: events, fewerThanTen: false }
    : { count: null, fewerThanTen: true };
}

/** One category as the record gives it, after the ten rule. */
export type TenRuled<Item> = {
  /** Null below the ten: the list speaks for itself. */
  count: number | null;
  items: Item[];
  /** Whether events past `CONTRIBUTION_ITEMS_MAX` were left out. */
  more: boolean;
};

/**
 * Apply the ten rule to a category's events, newest first: below
 * `CONTRIBUTION_MIN_COUNT` the list and no figure; from it the figure, with
 * the newest `CONTRIBUTION_ITEMS_MAX` events behind it.
 */
export function tenRule<Item>(items: readonly Item[]): TenRuled<Item> {
  if (items.length < CONTRIBUTION_MIN_COUNT) return { count: null, items: [...items], more: false };
  return {
    count: items.length,
    items: items.slice(0, CONTRIBUTION_ITEMS_MAX),
    more: items.length > CONTRIBUTION_ITEMS_MAX,
  };
}

/** Midnight starting `day` (`YYYY-MM-DD`) on the clock of `zone`. */
function midnightIn(day: string, zone: string): Date {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return instantOf({ year, month, day: date, hour: 0, minute: 0 }, zone);
}

/**
 * The instants a period of whole days runs between, on the clock of
 * `zone` (UTC if none): from the first day's midnight up to, not
 * including, the midnight after the last. A day the clocks change on is
 * 23 or 25 hours, as it was lived.
 */
export function periodBounds(from: string, to: string, zone = 'UTC'): { start: Date; end: Date } {
  return { start: midnightIn(from, zone), end: midnightIn(shiftDay(to, 1), zone) };
}

/** Days in a period, both ends included. */
export function periodDays(from: string, to: string): number {
  const { start, end } = periodBounds(from, to);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

/**
 * The categories whose events are audit events, so the range a file names
 * covers them: a changed or missing event in it fails the check. Their
 * titles, and who an issue is assigned to, are still read from the issue
 * or meeting as it is now.
 */
export const CONTRIBUTION_FROM_TRAIL: readonly ContributionCategory[] = [
  'finished',
  'filed',
  'reviews',
  'decisions',
  'meetingNotes',
];

/**
 * The categories read from tables that can change after the fact
 * (documents, time, meetings, answers, and who was waiting on an issue):
 * the check of a file says nothing about them.
 */
export const CONTRIBUTION_FROM_TABLES: readonly ContributionCategory[] =
  CONTRIBUTION_CATEGORIES.filter((category) => !CONTRIBUTION_FROM_TRAIL.includes(category));

/** The most events one check walks: a record of a busy year is still checked in parts. */
export const CONTRIBUTION_VERIFY_RANGE_MAX = 50_000;

/** Why a range cannot be checked as asked, or null when it can. */
export function verifyRangeProblem(range: {
  fromSeq: number;
  toSeq: number;
}): 'bad_range' | 'range_too_large' | null {
  const { fromSeq, toSeq } = range;
  if (!Number.isSafeInteger(fromSeq) || !Number.isSafeInteger(toSeq)) return 'bad_range';
  if (fromSeq < 1 || fromSeq > toSeq) return 'bad_range';
  if (toSeq - fromSeq > CONTRIBUTION_VERIFY_RANGE_MAX) return 'range_too_large';
  return null;
}

/**
 * A value as JSON with every object's keys in order, so the same record
 * gives the same text on the server and in the browser, whatever order
 * its keys arrived in.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, field]) => field !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, field]) => `${JSON.stringify(key)}:${canonicalJson(field)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * SHA-256 of a record's canonical JSON, as lowercase hex: the fingerprint a
 * downloaded file carries. Anyone who edits the file can write a new one,
 * so it shows a record was changed by mistake or carelessly, not that no
 * one changed it on purpose.
 */
export async function recordDigest(record: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(record));
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
