import { seatToday } from './seats.ts';

/**
 * Proxies at meetings (organization mode), without a database or React.
 * Off unless an owner or admin turns on "Allow proxies". Robis records
 * who voted for whom; the body's own rules decide whether a proxy vote
 * stands.
 *
 * The rules, kept simple on purpose and written down here:
 * - The holder of a voting seat on the meeting's day may appoint one
 *   proxy for that seat at that meeting: another person who holds a
 *   voting seat that day (never themselves, a guest or an agent), with
 *   instructions if wanted. One proxy per seat per meeting; the holder
 *   changes or revokes it until the seat has voted on any of the
 *   meeting's motions.
 * - A proxy is used only while the seat's holder is not present. A holder
 *   who is present votes themselves, and the proxy cannot.
 * - In a roll call or a secret ballot the proxy casts the seat's vote
 *   apart from their own. By voice or a show of hands, the chair's count
 *   may hold one vote for each voting seat present and each voting by
 *   proxy, less the seats that declared an interest.
 * - Quorum counts only people present: a seat voting by proxy never adds
 *   to it.
 * - A seat that declared an interest on a motion does not vote on it, by
 *   proxy or otherwise. A proxy's own declared interest belongs to their
 *   own seat and does not stop them casting the other seat's vote.
 * - Instructions are read by the holder who appointed, the proxy, and
 *   owners and admins; never by anyone else, and never in the minutes,
 *   the trail or a workspace export.
 */

/** The longest instructions a holder gives their proxy. */
export const PROXY_INSTRUCTIONS_MAX = 500;

/**
 * The day seats are counted on for a proxy at a meeting: the meeting's
 * own day while it is ahead, and today once it has begun (a repeating
 * meeting goes on past its first day).
 */
export function proxyDay(startsAt: Date, now: Date = new Date()): string {
  const meetingDay = seatToday(startsAt);
  const today = seatToday(now);
  return meetingDay > today ? meetingDay : today;
}

const MINUTE_MS = 60_000;

/** Whether a meeting is over: its last occurrence has run its length. */
export function meetingOver(
  meeting: { lastStartsAt: Date; durationMinutes: number },
  now: Date = new Date(),
): boolean {
  return meeting.lastStartsAt.getTime() + meeting.durationMinutes * MINUTE_MS <= now.getTime();
}

/**
 * The most votes a chair's count by voice or show of hands may hold: one
 * for each voting seat present and each voting by proxy, less the seats
 * among them that declared an interest.
 */
export function chairCountCap(seats: { present: number; byProxy: number; declared: number }) {
  return Math.max(0, seats.present + seats.byProxy - seats.declared);
}
