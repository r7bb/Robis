import { occurrencesBetween, type Repeating, wallOf } from './calendar.ts';

/**
 * A heads-up shortly before a meeting starts: each person in it hears,
 * about ten minutes before each occurrence, that it starts soon. No React
 * and no database, so the worker's sweep, the inbox and the tests share
 * one reading of which occurrences are due, how each is named once, and
 * how the notice reads.
 */

/** How long before an occurrence starts its heads-up goes. */
export const MEETING_SOON_LEAD_MINUTES = 10;

/**
 * How late a heads-up may still go: a worker catching up after a stop
 * says nothing of an occurrence that began longer ago than this.
 */
export const MEETING_SOON_GRACE_MS = 60_000;

const MINUTE_MS = 60_000;

/**
 * The starts of the occurrences whose heads-up is due at `now`: from a
 * minute ago up to ten minutes ahead, both ends included. Every week of a
 * repeat is worked out in the meeting's own zone (calendar.ts), so a
 * clock change there moves the instant and the heads-up with it.
 */
export function startsSoon(meeting: Repeating, now: Date): Date[] {
  const from = now.getTime() - MEETING_SOON_GRACE_MS;
  const to = now.getTime() + MEETING_SOON_LEAD_MINUTES * MINUTE_MS;
  // occurrencesBetween reads up to, not including, its end: a millisecond past.
  return occurrencesBetween(meeting, new Date(from), new Date(to + 1)).filter((start) => {
    const at = start.getTime();
    return at >= from && at <= to;
  });
}

/**
 * The one name of a heads-up for one occurrence: the same person is told
 * once for it however often the sweep runs, and an occurrence moved to
 * another time is a new one, told again at its new time.
 */
export function meetingSoonKey(meetingId: string, start: Date): string {
  return `meeting_soon:${meetingId}:${start.toISOString()}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The day (YYYY-MM-DD) an instant falls on, on the clock in `zone`. */
export function dayIn(instant: Date, zone: string): string {
  const wall = wallOf(instant, zone);
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
}

/**
 * Whether someone is away when an occurrence starts: the day it starts
 * on, on their own clock, is one of the days off they set.
 */
export function awayAt(timeOff: readonly string[], start: Date, zone: string): boolean {
  return timeOff.length > 0 && timeOff.includes(dayIn(start, zone));
}

/** Why a heads-up told earlier no longer holds. */
export type HeadsUpOvertaken = 'canceled' | 'moved';

/**
 * Whether a heads-up told for the occurrence starting at `startsAt` still
 * holds, read against the meeting as it is now: null while the meeting
 * still has an occurrence starting then, 'canceled' once it is called off,
 * 'moved' once no occurrence starts then any more. A longer or shorter
 * meeting at the same start is the same occurrence.
 */
export function headsUpOvertaken(
  meeting: Repeating & { canceledAt: Date | null },
  startsAt: string,
): HeadsUpOvertaken | null {
  if (meeting.canceledAt) return 'canceled';
  const start = Date.parse(startsAt);
  if (Number.isNaN(start)) return 'moved';
  const near = occurrencesBetween(meeting, new Date(start), new Date(start + 1));
  return near.some((at) => at.getTime() === start) ? null : 'moved';
}

/**
 * How a heads-up reads at `now`: "starts in 10 minutes" before it starts,
 * "is on now" while it runs and "has ended" after, so an entry read late
 * never says a meeting long over is about to start. One called off or
 * moved since says that instead.
 */
export function meetingSoonSaying(
  startsAt: string,
  endsAt: string | undefined,
  now: number,
  overtaken?: HeadsUpOvertaken,
) {
  if (overtaken === 'canceled') return 'was called off';
  if (overtaken === 'moved') return 'has moved';
  const start = Date.parse(startsAt);
  if (Number.isNaN(start)) return 'starts soon';
  if (now < start) {
    const minutes = Math.max(1, Math.ceil((start - now) / MINUTE_MS));
    return minutes === 1 ? 'starts in 1 minute' : `starts in ${minutes} minutes`;
  }
  const end = endsAt ? Date.parse(endsAt) : Number.NaN;
  return Number.isNaN(end) || now < end ? 'is on now' : 'has ended';
}
