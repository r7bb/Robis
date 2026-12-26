import {
  addDays,
  BLOCK_MINUTES_MAX,
  BLOCK_STEP_MINUTES,
  type BlockSpan,
  instantOf,
  PLAN_HOURS_DEFAULT,
  snapToStep,
  TIME_ENTRY_MINUTES_MAX,
  wallOf,
} from '@robis/shared';
import type { HourWindow } from '../calendar/hour-window.ts';
import type { Day } from '../calendar/week-model.ts';

/**
 * Plan my week, worked out: where a drop, a move or a resize lands, on
 * quarter hours and inside the hours the plan shows, and what the picker
 * offers. Pure, on instants in milliseconds and in an explicit zone, so it
 * is tested on any day, a clock change included.
 */

const MINUTE_MS = 60_000;
const STEP_MS = BLOCK_STEP_MINUTES * MINUTE_MS;
const DAY_HOURS = 24;
const MINUTES_IN_HOUR = 60;

/** What a drop from the list makes, until it is resized. */
const DROP_MINUTES = 60;

/** How long the picker offers: quarter hours up to two hours, then longer steps up to twelve. */
export const LENGTH_CHOICES = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720];

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** The hours the plan shows on one day, as instants: from its first hour to its last. */
export function windowSpan(day: Day, window: HourWindow, zone: string): BlockSpan {
  const start = instantOf({ ...day, hour: window.start, minute: 0 }, zone).getTime();
  const end =
    window.end >= DAY_HOURS
      ? instantOf(addDays(day, 1), zone).getTime()
      : instantOf({ ...day, hour: window.end, minute: 0 }, zone).getTime();
  return { start, end };
}

/** The instant a fraction of the way down the window points at. */
function pointAt(win: BlockSpan, fraction: number): number {
  return win.start + clamp(fraction, 0, 1) * (win.end - win.start);
}

/** The quarter hour under a fraction of the way down the window. */
export function quarterAt(win: BlockSpan, fraction: number): number {
  const offset = Math.floor((pointAt(win, fraction) - win.start) / STEP_MS) * STEP_MS;
  return win.start + Math.min(offset, win.end - win.start - STEP_MS);
}

/**
 * A span starting near `start`, `minutes` long, kept inside the window:
 * moved up when it would run past the end, and no longer than the window.
 */
export function fitInWindow(start: number, minutes: number, win: BlockSpan): BlockSpan {
  const length = Math.min(minutes * MINUTE_MS, win.end - win.start);
  const from = clamp(start, win.start, win.end - length);
  return { start: from, end: from + length };
}

/** An issue dropped from the list: an hour from the quarter hour under the pointer. */
export function dropSpan(win: BlockSpan, fraction: number, minutes = DROP_MINUTES): BlockSpan {
  return fitInWindow(quarterAt(win, fraction), minutes, win);
}

/**
 * A block moved so the point it was held by lands under the pointer: its
 * start on the nearest quarter hour, its length kept, inside the window.
 */
export function movedSpan(
  win: BlockSpan,
  fraction: number,
  lengthMinutes: number,
  heldMs: number,
): BlockSpan {
  return fitInWindow(snapToStep(pointAt(win, fraction) - heldMs), lengthMinutes, win);
}

/**
 * A block's end dragged to the pointer: on the nearest quarter hour, a
 * quarter hour long at least, twelve hours at most, and not past the
 * window (or past where it already ends, when it runs beyond the hours shown).
 */
export function resizedSpan(block: BlockSpan, win: BlockSpan, fraction: number): BlockSpan {
  const latest = Math.min(
    block.start + BLOCK_MINUTES_MAX * MINUTE_MS,
    Math.max(win.end, block.end),
  );
  const end = clamp(snapToStep(pointAt(win, fraction)), block.start + STEP_MS, latest);
  return { start: block.start, end };
}

export type Nudge = 'earlier' | 'later' | 'shorter' | 'longer';

/** A block a quarter hour earlier, later, shorter or longer, from the keyboard; null when it cannot go. */
export function nudged(block: BlockSpan, nudge: Nudge, win: BlockSpan): BlockSpan | null {
  const { start, end } = block;
  switch (nudge) {
    case 'earlier':
      return start - STEP_MS >= win.start ? { start: start - STEP_MS, end: end - STEP_MS } : null;
    case 'later':
      return end + STEP_MS <= win.end ? { start: start + STEP_MS, end: end + STEP_MS } : null;
    case 'shorter':
      return end - STEP_MS - start >= STEP_MS ? { start, end: end - STEP_MS } : null;
    case 'longer': {
      const longer = end + STEP_MS;
      const fits = longer - start <= BLOCK_MINUTES_MAX * MINUTE_MS && longer <= win.end;
      return fits ? { start, end: longer } : null;
    }
  }
}

/** Where a span sits in the window, as fractions from its top, cut at its edges; null when outside. */
export function placeInWindow(span: BlockSpan, win: BlockSpan) {
  const length = win.end - win.start;
  const top = Math.max(0, (span.start - win.start) / length);
  const bottom = Math.min(1, (span.end - win.start) / length);
  return bottom > top ? { top, height: bottom - top } : null;
}

/** Minutes since midnight in `zone` of an instant. */
export function minuteOfDay(at: number, zone: string): number {
  const wall = wallOf(new Date(at), zone);
  return wall.hour * MINUTES_IN_HOUR + wall.minute;
}

/** "08:15", for a minute of the day. */
export function clockOf(minute: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minute / MINUTES_IN_HOUR))}:${pad(minute % MINUTES_IN_HOUR)}`;
}

/** The start times a picker offers: every quarter hour the window shows, but its last. */
export function startChoices(window: HourWindow): number[] {
  const choices: number[] = [];
  for (
    let minute = window.start * MINUTES_IN_HOUR;
    minute < window.end * MINUTES_IN_HOUR;
    minute += BLOCK_STEP_MINUTES
  ) {
    choices.push(minute);
  }
  return choices;
}

/** The block a picker makes: on `day` from `minute` after its midnight, `minutes` long. */
export function pickedSpan(day: Day, minute: number, minutes: number, zone: string): BlockSpan {
  const hour = Math.floor(minute / MINUTES_IN_HOUR);
  const start = instantOf({ ...day, hour, minute: minute % MINUTES_IN_HOUR }, zone).getTime();
  return { start, end: start + minutes * MINUTE_MS };
}

/** Why a day is greyed: a day off for the workspace, or one the person is away; null for neither. */
export type DayMark = 'dayOff' | 'away' | null;

export function dayMark(
  key: string,
  daysOff: readonly string[],
  timeOff: readonly string[],
): DayMark {
  if (daysOff.includes(key)) return 'dayOff';
  if (timeOff.includes(key)) return 'away';
  return null;
}

/** The hours a person picked, as kept on this device; the default for anything unreadable. */
export function readPlanHours(stored: string | null): HourWindow {
  const fallback = { ...PLAN_HOURS_DEFAULT };
  if (!stored) return fallback;
  try {
    const value = JSON.parse(stored) as { start?: unknown; end?: unknown };
    const { start, end } = value;
    if (!Number.isInteger(start) || !Number.isInteger(end)) return fallback;
    const from = start as number;
    const to = end as number;
    return from >= 0 && to <= DAY_HOURS && from < to ? { start: from, end: to } : fallback;
  } catch {
    return fallback;
  }
}

/** A timer started from a block, as kept on this device. */
export type RunningTimer = { issueId: string; issueKey: string; startedAt: number };

export function readTimer(stored: string | null): RunningTimer | null {
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as Partial<RunningTimer>;
    const ok =
      typeof value.issueId === 'string' &&
      typeof value.issueKey === 'string' &&
      typeof value.startedAt === 'number' &&
      Number.isFinite(value.startedAt);
    return ok ? (value as RunningTimer) : null;
  } catch {
    return null;
  }
}

/** The minutes a timer logs when stopped: rounded, a minute at least and a day at most. */
export function timerMinutes(startedAt: number, now: number): number {
  return clamp(Math.round((now - startedAt) / MINUTE_MS), 1, TIME_ENTRY_MINUTES_MAX);
}
