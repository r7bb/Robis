import { addDays, instantOf } from '@robis/shared';
import { MEETING_MAX_MINUTES, MEETING_MIN_MINUTES } from '@robis/shared/limits';
import type { Day } from './week-model.ts';

/**
 * Making a meeting by pressing on empty time and dragging down (or up) a
 * day's column: where the press lands, snapped to a quarter hour, and the
 * span it covers. A press without a drag means half an hour. Pure, and in
 * an explicit zone, so a day of 23 or 25 hours is measured as it is.
 */

const MINUTE_MS = 60_000;
/** Times snap to this many minutes. */
const SNAP_MINUTES = 15;
/** What a press without a drag makes. */
const CLICK_MINUTES = 30;

function dayBounds(day: Day, zone: string) {
  const start = instantOf(day, zone).getTime();
  const end = instantOf(addDays(day, 1), zone).getTime();
  return { start, end };
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** The instant `fraction` of the way down the day, snapped down to a quarter hour. */
export function snapAt(day: Day, fraction: number, zone: string): Date {
  const { start, end } = dayBounds(day, zone);
  const step = SNAP_MINUTES * MINUTE_MS;
  const offset = Math.floor((clamp01(fraction) * (end - start)) / step) * step;
  return new Date(start + Math.min(offset, end - start - step));
}

/**
 * The meeting a press from `from` to `to` (fractions down the day) makes:
 * whichever way it was dragged, at least a quarter hour, never past the
 * day's end, and half an hour for a press that did not move.
 */
export function draftSpan(
  day: Day,
  zone: string,
  from: number,
  to: number,
): { start: Date; minutes: number } {
  const { end: dayEnd } = dayBounds(day, zone);
  const top = snapAt(day, Math.min(from, to), zone);
  const bottom = snapAt(day, Math.max(from, to), zone);
  const dragged = (bottom.getTime() - top.getTime()) / MINUTE_MS;
  // The quarter hour the pointer is in counts as covered.
  const wanted = dragged === 0 ? CLICK_MINUTES : dragged + SNAP_MINUTES;
  const room = (dayEnd - top.getTime()) / MINUTE_MS;
  const minutes = Math.max(MEETING_MIN_MINUTES, Math.min(wanted, room, MEETING_MAX_MINUTES));
  return { start: top, minutes };
}

/** "45 min", "1 h", "1 h 30 min": how long a draft is, as it is dragged. */
export function spanWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
