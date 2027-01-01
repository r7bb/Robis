/**
 * A meeting's papers (a board pack): the workspace documents to read
 * before a meeting, in order. Kept here so the API, the web app and the
 * tests agree on the limits.
 */

import { occurrences, type Repeating } from './calendar.ts';

/** The most papers one meeting carries. */
export const MEETING_PAPERS_MAX = 20;

/** Changes to papers, and marks as read, one person makes in a minute. */
export const MEETING_PAPER_WRITES_PER_MINUTE = 60;

/** The longest note one person keeps on one paper, in characters. */
export const PAPER_NOTE_MAX = 4000;

/** The most notes others shared that one paper lists, newest first. */
export const SHARED_PAPER_NOTES_MAX = 50;

/** Saves of your own notes on papers in a minute. */
export const PAPER_NOTE_WRITES_PER_MINUTE = 30;

/** How far ahead Your day looks for meetings with papers to read. */
export const MY_PAPERS_AHEAD_DAYS = 7;

/** How long after the papers are sent before they may be sent again. */
export const PAPERS_RESEND_HOURS = 24;

const HOUR_MS = 3_600_000;

/** When the papers may be sent again: null while they never have been. */
export function papersSendableAgainAt(sentAt: Date | null): Date | null {
  return sentAt ? new Date(sentAt.getTime() + PAPERS_RESEND_HOURS * HOUR_MS) : null;
}

/**
 * The start of a meeting's last week, or its only start: papers may be
 * sent until then, so a weekly meeting's papers still go out after its
 * first week.
 */
export function lastMeetingStart(meeting: Repeating): Date {
  return occurrences(meeting).at(-1) ?? meeting.startsAt;
}

/** Whether the papers may be sent at `now`: never sent, or sent a day or more ago. */
export function mayResendPapers(sentAt: Date | null, now: Date): boolean {
  const again = papersSendableAgainAt(sentAt);
  return again === null || now.getTime() >= again.getTime();
}

/**
 * Someone asked to a meeting, with their answer (`no` is a decline) and
 * how many of its papers they may open.
 */
export type PaperReader = { userId: string; response: string; papers: number };

/**
 * Who is told the papers are ready, and how many each may read: everyone
 * asked who has not declined, but not the sender, and not someone none of
 * whose papers they may open. The list given is left as it was.
 */
export function papersToTell(
  readers: readonly PaperReader[],
  senderId: string,
): { userId: string; papers: number }[] {
  return readers
    .filter((one) => one.userId !== senderId && one.response !== 'no' && one.papers > 0)
    .map(({ userId, papers }) => ({ userId, papers }));
}
