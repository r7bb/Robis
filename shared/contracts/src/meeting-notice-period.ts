/**
 * A meeting's notice period (organization mode), without a database or
 * React. Many bodies' rules say a meeting needs some days' notice. An
 * owner or admin may write down how many; Robis then says where a
 * meeting was called with less. It records and warns: it never stops a
 * meeting, and the body's own rules decide what short notice means.
 *
 * The rules, written down here:
 * - Notice is given when a meeting is made, and again whenever its start
 *   moves.
 * - Days given are whole days between then and the start, counted down
 *   on the wall clock in the meeting's time zone: six days and 23 hours
 *   is six days, and a week across a change of the clocks is still seven.
 * - Notice is short when fewer days were given than asked. Exactly the
 *   days asked is enough.
 * - Off (no days set) or outside organization mode, no notice is short.
 */

import { wallOf } from './calendar.ts';

/** The fewest and most days of notice a workspace may ask for. */
export const MEETING_NOTICE_DAYS_MIN = 1;
export const MEETING_NOTICE_DAYS_MAX = 60;

const DAY_MS = 86_400_000;

/** An instant as the wall clock in `zone` shows it, read as if it were UTC. */
function wallMs(instant: Date, zone: string): number {
  const wall = wallOf(instant, zone);
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
}

/** Fewer days of notice given than the workspace asks for. */
export type ShortNotice = { givenDays: number; askedDays: number };

/** The days of notice asked for that apply: only in organization mode. */
export function noticeDaysInEffect(workspace: {
  organizationMode: boolean;
  meetingNoticeDays: number | null;
}): number | null {
  return workspace.organizationMode ? workspace.meetingNoticeDays : null;
}

/**
 * Whether a meeting was called at short notice: null when enough notice
 * was given or none is asked, else the whole days given and the days
 * asked. A start at or before the notice gave no days; a start that is
 * no time at all says nothing.
 */
export function noticeShort({
  noticeGivenAt,
  startsAt,
  noticeDays,
  timeZone,
}: {
  noticeGivenAt: Date | string;
  startsAt: Date | string;
  noticeDays: number | null;
  /** The meeting's time zone, whose wall clock the days are counted on. */
  timeZone: string;
}): ShortNotice | null {
  const start = new Date(startsAt);
  const given = new Date(noticeGivenAt);
  // Off, or a start still being typed that is no time yet.
  if (noticeDays === null || Number.isNaN(start.getTime() - given.getTime())) return null;
  const span = wallMs(start, timeZone) - wallMs(given, timeZone);
  const givenDays = Math.max(0, Math.floor(span / DAY_MS));
  return givenDays >= noticeDays ? null : { givenDays, askedDays: noticeDays };
}
