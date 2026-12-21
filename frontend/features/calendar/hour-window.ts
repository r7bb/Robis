import { wallOf } from '@robis/shared';
import { type Day, dateKey, hourAt } from './week-model.ts';

/**
 * The hours the week grid shows, so a week fits one screen without
 * scrolling: the working day by default, widened to take in any meeting of
 * the week and the line for now. Pure, and in an explicit zone, so a day
 * the clocks change on is laid out as long as it really is.
 */

/** The window when nothing asks for more: 08:00 to 19:00. */
const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 19;
const DAY_HOURS = 24;

export type HourWindow = { start: number; end: number };

type Timed = { start: Date; minutes: number };

/** The hours a meeting covers, on its own first day: to 24 when it runs past midnight. */
function hoursOf({ start, minutes }: Timed, zone: string): HourWindow {
  const from = wallOf(start, zone);
  const to = wallOf(new Date(start.getTime() + minutes * 60_000), zone);
  const sameDay = from.year === to.year && from.month === to.month && from.day === to.day;
  // A meeting running past midnight shows on the next morning too, from 00:00.
  if (!sameDay) return { start: to.hour > 0 || to.minute > 0 ? 0 : from.hour, end: DAY_HOURS };
  return { start: from.hour, end: to.minute > 0 ? to.hour + 1 : to.hour };
}

/**
 * The week's hours: 08:00 to 19:00, opened out to the earliest start and the
 * latest end of its meetings, and to the hour now when now is in the week.
 */
export function hourWindow({
  meetings,
  days,
  now,
  zone,
}: {
  meetings: readonly Timed[];
  days: readonly Day[];
  now: Date;
  zone: string;
}): HourWindow {
  let start = DEFAULT_START_HOUR;
  let end = DEFAULT_END_HOUR;
  for (const meeting of meetings) {
    const hours = hoursOf(meeting, zone);
    start = Math.min(start, hours.start);
    end = Math.max(end, hours.end);
  }
  const today = wallOf(now, zone);
  const todayKey = dateKey({ ...today, hour: 0, minute: 0 });
  if (days.some((day) => dateKey(day) === todayKey)) {
    start = Math.min(start, today.hour);
    end = Math.max(end, today.hour + 1);
  }
  return { start: Math.max(0, start), end: Math.min(DAY_HOURS, Math.max(end, start + 1)) };
}

/** Where the window begins and ends in a day, as fractions of that day. */
export type Edges = { from: number; to: number };

export function windowEdges(day: Day, window: HourWindow, zone: string): Edges {
  return {
    from: window.start === 0 ? 0 : hourAt(day, window.start, zone),
    to: window.end >= DAY_HOURS ? 1 : hourAt(day, window.end, zone),
  };
}

/** A fraction of the day as a fraction of the window: below 0 or above 1 is outside it. */
export function intoWindow(fraction: number, edges: Edges): number {
  return (fraction - edges.from) / (edges.to - edges.from);
}

/** A fraction of the window (a pointer in the column) back to a fraction of the day. */
export function outOfWindow(fraction: number, edges: Edges): number {
  return edges.from + fraction * (edges.to - edges.from);
}

/** A span placed in the day, placed in the window instead: cut at its edges, or null when outside. */
export function clipToWindow(
  at: { top: number; height: number } | null,
  edges: Edges,
): { top: number; height: number } | null {
  if (!at) return null;
  const top = Math.max(0, intoWindow(at.top, edges));
  const bottom = Math.min(1, intoWindow(at.top + at.height, edges));
  return bottom > top ? { top, height: bottom - top } : null;
}

/** Where now sits in the window, or null when it is outside it (or not today). */
export function nowInWindow(nowAt: number | null, edges: Edges): number | null {
  if (nowAt === null) return null;
  const at = intoWindow(nowAt, edges);
  return at >= 0 && at <= 1 ? at : null;
}

/** The height of an hour's label, and of the time now beside them, in pixels. */
const HOUR_LABEL_PX = 16;

/**
 * The hours whose labels the time now would print over, at this many pixels
 * to the hour, so they step aside for it: the nearest on a roomy screen,
 * both neighbours when the hours are short. The window's own edges carry no
 * label, so only the hours inside it count.
 */
export function hoursCoveredByNow(window: HourWindow, nowAt: number, hourPx: number): number[] {
  const nowHour = window.start + nowAt * (window.end - window.start);
  const covered: number[] = [];
  for (let hour = window.start + 1; hour < window.end; hour += 1) {
    if (Math.abs(nowHour - hour) * hourPx < HOUR_LABEL_PX) covered.push(hour);
  }
  return covered;
}
