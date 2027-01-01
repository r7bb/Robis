import { occurrencesBetween, type Repeating } from './calendar.ts';

/**
 * The organiser's papers nudge on Your day, without React or a database:
 * which coming meetings still have their papers to chase or send. A
 * meeting is listed from its next start within the week ahead while it
 * stands, has not started (for a weekly meeting, its last week, as the
 * papers' sending reads it) and its papers have not been sent, and only
 * once it has something to chase or send: a paper on it, or an agenda
 * item still waiting for its paper.
 */

/** How many days ahead Your day looks for meetings whose papers to send. */
export const PAPERS_TO_SEND_AHEAD_DAYS = 7;

const DAY_MS = 24 * 60 * 60_000;

/** A meeting as the nudge reads it. */
export type PapersToSendMeeting = Repeating & {
  canceled: boolean;
  /** When its papers were last sent; null while they never have been. */
  papersSentAt: Date | null;
};

/**
 * The start Your day names for a meeting at `now`: its next one, if it
 * falls within the week ahead. Null for a meeting called off, sent,
 * started (its next start is not after `now`), or further out.
 */
export function papersToSendStart(meeting: PapersToSendMeeting, now: Date): Date | null {
  if (meeting.canceled || meeting.papersSentAt !== null) return null;
  const until = new Date(now.getTime() + PAPERS_TO_SEND_AHEAD_DAYS * DAY_MS);
  const next = occurrencesBetween(meeting, now, until).find(
    (start) => start.getTime() > now.getTime(),
  );
  return next ?? null;
}

/** What a meeting has to chase or send: papers on it, and items still waiting for theirs. */
export type PapersToSendCounts = { papers: number; waiting: number };

/** Whether there is anything to chase or send: a paper, or an item waiting for one. */
export function hasPapersToSend(counts: PapersToSendCounts): boolean {
  return counts.papers > 0 || counts.waiting > 0;
}
