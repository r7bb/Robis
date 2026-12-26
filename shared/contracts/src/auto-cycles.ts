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
  const made: PlannedCycle[] = [];
  for (let index = first; index <= first + schedule.ahead; index++) {
    const slot = cycleSlot(schedule, index);
    if (existing.some((cycle) => spansOverlap(cycle, slot))) continue;
    made.push({ name: `${word} ${existing.length + made.length + 1}`, ...slot });
  }
  return made;
}

/**
 * Which ended cycle's unfinished work moves on, and where: the cycle that
 * ended most recently before `today`, to the first cycle that starts after
 * it. Null when none has ended, or nothing follows it yet.
 */
export function rolloverStep<T extends Span>(
  cycles: readonly T[],
  today: string,
): { from: T; to: T } | null {
  const ended = cycles.filter((cycle) => cycle.endsOn < today);
  if (ended.length === 0) return null;
  const from = ended.reduce((latest, cycle) => (cycle.endsOn > latest.endsOn ? cycle : latest));
  const later = cycles.filter((cycle) => cycle.startsOn > from.endsOn);
  if (later.length === 0) return null;
  const to = later.reduce((soonest, cycle) =>
    cycle.startsOn < soonest.startsOn ? cycle : soonest,
  );
  return { from, to };
}
