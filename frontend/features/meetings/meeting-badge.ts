import { formatRelative, formatUntil } from '../../lib/time.ts';

const MINUTE_MS = 60_000;

export type MeetingBadge = { text: string; tone: 'accent' | 'muted'; ended: boolean };

/**
 * A meeting's badge in the list: how long until it starts, and "now" while
 * it runs, in the accent; once it has ended, how long ago, muted. Without
 * the end, a meeting held a week ago said "now" under Recent.
 */
export function meetingBadge(
  startsAt: string | Date,
  durationMinutes: number,
  now: number = Date.now(),
): MeetingBadge {
  const ends = new Date(startsAt).getTime() + durationMinutes * MINUTE_MS;
  if (now >= ends) return { text: formatRelative(startsAt, now), tone: 'muted', ended: true };
  return { text: formatUntil(startsAt, now), tone: 'accent', ended: false };
}
