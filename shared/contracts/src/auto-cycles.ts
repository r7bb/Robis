import { canonicalZone } from './calendar.ts';
import { dayIn } from './meeting-soon.ts';

/**
 * Automatic cycles (Linear's cycle schedule): a board that turns them on has
 * Robis keep its current cycle and a few more planned ahead, each the same
 * number of weeks long, with an optional rest between them, and once one
 * ends its unfinished issues move on to the next. The planning is kept here,
 * apart from the database, so it is tested on its own; the API's job and the
 * board's settings both call it.
 *
 * Days are calendar days (`2026-12-26`), read on the board's chosen clock,
 * as cycles store them.
 */

/** How long each automatic cycle is, in weeks. */
export const CYCLE_WEEKS_MIN = 1;
export const CYCLE_WEEKS_MAX = 8;
/** Days of rest between one automatic cycle and the next. */
export const CYCLE_COOLDOWN_MAX = 14;
/** How many cycles are kept planned beyond the current one. */
export const CYCLES_AHEAD_MIN = 1;
export const CYCLES_AHEAD_MAX = 6;
export const CYCLES_AHEAD_DEFAULT = 2;

const DAY_MS = 86_400_000;
const DAYS_IN_WEEK = 7;

/** A calendar day moved on by `days`: "2026-11-24" and 3 is "2026-11-27". */
export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from one calendar day to another; negative when `to` is earlier. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

type Span = { startsOn: string; endsOn: string };

/** Whether two spans of days share any day, both ends counted: a board's cycles never do. */
export function spansOverlap(a: Span, b: Span): boolean {
  return a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;
}

/**
 * The first day from `today` no cycle covers: today, or the day after the
 * last cycle planned that has not ended, so a new one never overlaps.
 */
export function firstFreeDay(cycles: readonly { endsOn: string }[], today: string): string {
  const last = cycles.reduce(
    (latest, cycle) => (cycle.endsOn > latest ? cycle.endsOn : latest),
    '',
  );
  return last >= today ? shiftDay(last, 1) : today;
}

/** A board's schedule for automatic cycles. */
export type CycleSchedule = {
  weeks: number;
  cooldownDays: number;
  /** The first cycle's first day; each after starts a cycle and its rest later. */
  startsOn: string;
  /** How many beyond the current (or next) one to keep planned. */
  ahead: number;
};

/** The days of the schedule's `index`th cycle, the first being 0. */
export function cycleSlot(schedule: CycleSchedule, index: number): Span {
  const length = schedule.weeks * DAYS_IN_WEEK;
  const startsOn = shiftDay(schedule.startsOn, index * (length + schedule.cooldownDays));
  return { startsOn, endsOn: shiftDay(startsOn, length - 1) };
}

/**
 * The index of the first cycle that has not ended by `today`: the one
 * running now, or, during a rest or before the first, the next to start.
 */
function firstOpenIndex(schedule: CycleSchedule, today: string): number {
  const since = daysBetween(schedule.startsOn, today);
  if (since < 0) return 0;
  const index = Math.floor(since / (schedule.weeks * DAYS_IN_WEEK + schedule.cooldownDays));
  return cycleSlot(schedule, index).endsOn < today ? index + 1 : index;
}

/** The word a board's cycles are named with, in the language of whoever made the board. */
export function cycleWord(locale: string | null | undefined): string {
  return locale === 'es' ? 'Ciclo' : 'Cycle';
}

export type PlannedCycle = { name: string; startsOn: string; endsOn: string };

/**
 * The cycles to make so that the current one (or, between cycles, the next)
 * and `ahead` more exist. A slot that shares any day with a cycle already
 * on the board, planned by hand or made before, is left to that one, so
 * nothing overlaps and planning twice makes nothing new. Each is named in
 * sequence after the board's count of cycles, as a cycle planned by hand is
 * offered ("Cycle 4" on a board with three).
 */
export function cyclesToCreate(
  schedule: CycleSchedule,
  today: string,
  existing: readonly Span[],
  word: string,
): PlannedCycle[] {
  const first = firstOpenIndex(schedule, today);
  // A cycle already on the board for today (one planned by hand, say) is the
  // current one, so a first slot still to come counts as one of those ahead.
  const coveredToday = existing.some((cycle) => cycle.startsOn <= today && today <= cycle.endsOn);
  const firstIsAhead = cycleSlot(schedule, first).startsOn > today;
  const last = first + schedule.ahead - (coveredToday && firstIsAhead ? 1 : 0);
  const made: PlannedCycle[] = [];
  for (let index = first; index <= last; index++) {
    const slot = cycleSlot(schedule, index);
    if (existing.some((cycle) => spansOverlap(cycle, slot))) continue;
    made.push({ name: `${word} ${existing.length + made.length + 1}`, ...slot });
  }
  return made;
}

/**
 * Whether a cycle ended on or after the day automatic cycles were turned on,
 * that day read on the cycle's own calendar: only then is its unfinished
 * work moved on by itself. Never while they are off (no moment).
 */
export function endedSinceOn(
  cycle: { endsOn: string; timeZone: string },
  since: Date | null,
): boolean {
  if (!since) return false;
  return cycle.endsOn >= dayIn(since, canonicalZone(cycle.timeZone) ?? 'UTC');
}

/**
 * Which ended cycle's unfinished work moves on, and where: the cycle that
 * ended most recently before `today`, to the first cycle that starts after
 * it. Null when none has ended, nothing follows it yet, or it ended before
 * automatic cycles were turned on (`since`): turning them on never reaches
 * back into a cycle that was already over.
 */
export function rolloverStep<T extends Span & { timeZone: string }>(
  cycles: readonly T[],
  today: string,
  since: Date | null,
): { from: T; to: T } | null {
  const ended = cycles.filter((cycle) => cycle.endsOn < today);
  if (ended.length === 0) return null;
  const from = ended.reduce((latest, cycle) => (cycle.endsOn > latest.endsOn ? cycle : latest));
  if (!endedSinceOn(from, since)) return null;
  const later = cycles.filter((cycle) => cycle.startsOn > from.endsOn);
  if (later.length === 0) return null;
  const to = later.reduce((soonest, cycle) =>
    cycle.startsOn < soonest.startsOn ? cycle : soonest,
  );
  return { from, to };
}
