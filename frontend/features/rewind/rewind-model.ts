import type { IssueStatus } from '@robis/shared';

/**
 * Rewind on the board (R5), the parts with no screen: the moment kept in
 * the address, where a moment sits on the timeline, the stops the arrow
 * keys and the Previous and Next change buttons go to, and what changed
 * between a past board and now.
 */

/** The address's word for the moment a board is rewound to: `?at=2026-12-15T16:12:00Z`. */
export const REWIND_PARAM = 'at';

const DAY_MS = 86_400_000;

/** An ISO date and time with its offset, as a pasted link carries it; seconds optional. */
const ISO_MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

/** The moment in the address, or null when there is none or it is not one. */
export function parseRewindAt(value: string | null | undefined): Date | null {
  if (!value || !ISO_MOMENT.test(value)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** A moment as the address and the API take it, to the second: `2026-12-15T16:12:00Z`. */
export function rewindParam(at: Date): string {
  return `${at.toISOString().slice(0, 19)}Z`;
}

/**
 * A moment to the millisecond when it has one, as a decision's or a
 * document version's does, so a link to it opens exactly then; on the
 * second, as the board's timeline writes it.
 */
export function exactRewindParam(at: Date): string {
  return at.getUTCMilliseconds() === 0 ? rewindParam(at) : at.toISOString();
}

/**
 * The address's query with the moment set, or taken out for Back to now;
 * the rest kept. `exact` keeps a moment's milliseconds (`exactRewindParam`).
 */
export function withRewindAt(search: string, at: Date | null, exact = false): string {
  const next = new URLSearchParams(search);
  if (at) next.set(REWIND_PARAM, exact ? exactRewindParam(at) : rewindParam(at));
  else next.delete(REWIND_PARAM);
  return next.toString();
}

/** The timeline's ends, as times. */
export type Span = { from: number; to: number };

/** Where a moment sits on the track, from 0 (its start) to 1 (now). */
export function fractionOf(at: number, span: Span): number {
  const width = span.to - span.from;
  if (width <= 0) return 1;
  return Math.min(1, Math.max(0, (at - span.from) / width));
}

/** The moment at a place on the track, to the second. */
export function momentAt(fraction: number, span: Span): number {
  const clamped = Math.min(1, Math.max(0, fraction));
  return Math.round((span.from + clamped * (span.to - span.from)) / 1000) * 1000;
}

/** A day (UTC, `2026-12-15`) with changes, as the API counts them. */
export type ChangeDay = { day: string; count: number };

/** A tick on the track: its day, where it sits, and how tall, 1 for the busiest day. */
export type Tick = { day: string; count: number; left: number; weight: number };

const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * The track's ticks, one per day with changes, at the middle of the day
 * (held inside the track). Heights grow with the count on a log scale, so
 * a day of a hundred changes does not flatten a day of three; every tick is
 * at least a third of the tallest, so a day of one change is still seen.
 */
export function tickLayout(days: readonly ChangeDay[], span: Span): Tick[] {
  const busiest = Math.max(1, ...days.map((d) => d.count));
  const scale = Math.log1p(busiest);
  return days
    .filter((d) => d.count > 0)
    .map((d) => ({
      day: d.day,
      count: d.count,
      left: fractionOf(dayStart(d.day) + DAY_MS / 2, span),
      weight: Math.max(1 / 3, Math.log1p(d.count) / scale),
    }));
}

/**
 * Where Previous change and Next change go, oldest first: the timeline's
 * start (the board before its first change) and the close of each day with
 * changes, the last held to now. The API counts by day, so a day's changes
 * are one step.
 */
export function changeStops(days: readonly ChangeDay[], span: Span): number[] {
  const ends = days
    .filter((d) => d.count > 0)
    .map((d) => Math.min(dayStart(d.day) + DAY_MS - 1000, span.to))
    .filter((end) => end > span.from);
  return [...new Set([span.from, ...ends, span.to])].sort((a, b) => a - b);
}

/** How far from a stop still counts as at it: the board's moments are to the second. */
const STEP_SLACK_MS = 999;

/**
 * The stop before or after `at`, or null at either end. `slack` is how far
 * from a stop still counts as at it: none for stops that are exact, as a
 * document's versions are, which can be a moment apart.
 */
export function stepFrom(
  stops: readonly number[],
  at: number,
  direction: -1 | 1,
  slack = STEP_SLACK_MS,
): number | null {
  if (direction < 0) {
    const before = stops.filter((stop) => stop < at - slack);
    return before.length > 0 ? (before[before.length - 1] ?? null) : null;
  }
  return stops.find((stop) => stop > at + slack) ?? null;
}

/** A card as the past board has it: its column, if the record knows it. */
type PastCard = { id: string; status?: IssueStatus; stateId?: string | null };
/** A card on the board now. */
type NowCard = { id: string; status: IssueStatus; stateId?: string | null; pending?: boolean };

/** How a past card stands now: gone from the board, or in another column. */
export type SinceMark = { kind: 'removed' } | { kind: 'moved'; to: string };

/**
 * Compare with now: each past card that is no longer on the board or is in
 * another column now, and the cards on the board now that were not then.
 * A past card whose column is not known is never called moved; a card not
 * yet sent from this device is not counted as added.
 */
export function compareWithNow<N extends NowCard>(
  past: readonly PastCard[],
  now: readonly N[],
  columnOf: (card: { status: IssueStatus; stateId?: string | null }) => string,
): { marks: Map<string, SinceMark>; added: N[] } {
  const nowById = new Map(now.map((card) => [card.id, card]));
  const pastIds = new Set(past.map((card) => card.id));
  const marks = new Map<string, SinceMark>();
  for (const card of past) {
    const current = nowById.get(card.id);
    if (!current) {
      marks.set(card.id, { kind: 'removed' });
      continue;
    }
    if (card.status === undefined) continue;
    const then = columnOf({ status: card.status, stateId: card.stateId ?? null });
    const to = columnOf(current);
    if (then !== to) marks.set(card.id, { kind: 'moved', to });
  }
  const added = now.filter((card) => !card.pending && !pastIds.has(card.id));
  return { marks, added };
}

/** The fields the "known" line speaks of, in the order it names them. */
const KNOWN_FIELDS = ['status', 'title', 'assigneeId', 'priority', 'labels', 'dueOn'] as const;
export type KnownField = (typeof KNOWN_FIELDS)[number];

/** Fields the record knew from one moment: null for the board's beginning. */
export type KnownGroup = { fields: KnownField[]; from: string | null };

/**
 * What the record knows, grouped by when it starts: fields known from the
 * board's first event are "from the beginning", the rest by the day they
 * were first recorded (on the reader's clock, via `dayOf`), and fields not
 * recorded at all by then in a last group with `unknown` set.
 */
export function knownGroups(
  knownFrom: Partial<Record<KnownField, string>>,
  dayOf: (at: string) => string,
): { groups: KnownGroup[]; unknown: KnownField[] } {
  const start = knownFrom.title ?? knownFrom.status;
  const groups: KnownGroup[] = [];
  const unknown: KnownField[] = [];
  for (const field of KNOWN_FIELDS) {
    const at = knownFrom[field];
    if (!at) {
      unknown.push(field);
      continue;
    }
    const from = start && Date.parse(at) <= Date.parse(start) ? null : at;
    const key = from === null ? null : dayOf(from);
    const same = groups.find((g) => (g.from === null ? key === null : dayOf(g.from) === key));
    if (same) same.fields.push(field);
    else groups.push({ fields: [field], from });
  }
  return { groups, unknown };
}
