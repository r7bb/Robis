import type { Repeating } from './calendar.ts';
import { lastMeetingStart } from './meeting-papers.ts';
import { dayIn } from './meeting-soon.ts';
import { dayBefore } from './seats.ts';

/**
 * A meeting's papers deadline: the day, in the meeting's own time zone, by
 * which each presenter links the paper their agenda item rests on. No
 * React and no database, so the API, the worker's reminder, Your day, the
 * agenda card and the tests share one reading of when a paper is due, when
 * it is late, and when each reminder goes.
 *
 * An item waits for its paper while the meeting has a deadline, the item
 * has a presenter and no linked document, the reader may read the item in
 * full (a closed session item only for members and up), and the meeting is
 * neither called off nor started. A weekly meeting counts as started once
 * its last week has, as its papers do (`lastMeetingStart`).
 */

/** How many days before the deadline Your day starts listing an item still waiting. */
export const PAPERS_DUE_AHEAD_DAYS = 7;

/** A meeting as its papers deadline reads it. */
export type PapersDueMeeting = Repeating & {
  /** The deadline, `2027-01-08`, in the meeting's time zone; null for none. */
  papersDueOn: string | null;
  canceled: boolean;
};

/** An agenda item as its papers deadline reads it. */
export type PapersDueItem = {
  presenterId: string | null;
  /** Whether a document is linked, whether or not the reader may open it. */
  hasDocument: boolean;
  closed: boolean;
};

/** Where an item waiting for its paper stands: still due, or late. */
export type PaperDue = { dueOn: string; late: boolean };

/**
 * The latest day a deadline may be: the meeting's day in its time zone,
 * or, for a weekly meeting, its last week's.
 */
export function papersDueLatestOn(meeting: Repeating): string {
  return dayIn(lastMeetingStart(meeting), meeting.timeZone);
}

/** Whether a deadline may be set on `day`: on or before the meeting's day. */
export function papersDueAllowed(day: string, meeting: Repeating): boolean {
  return day <= papersDueLatestOn(meeting);
}

/** Whether a deadline has passed at `now`: from the day after it, in the meeting's zone. */
export function paperLate(dueOn: string, timeZone: string, now: Date): boolean {
  return dayIn(now, timeZone) > dueOn;
}

/**
 * Whether an item waits for its paper at `now`, for a reader who reads
 * closed session items in full (`readsClosed`) or not.
 */
export function waitsForPaper(
  meeting: PapersDueMeeting,
  item: PapersDueItem,
  readsClosed: boolean,
  now: Date,
): boolean {
  if (meeting.papersDueOn === null || meeting.canceled) return false;
  // A meeting moved earlier than its deadline leaves the deadline meaningless.
  if (!papersDueAllowed(meeting.papersDueOn, meeting)) return false;
  if (lastMeetingStart(meeting).getTime() <= now.getTime()) return false;
  if (item.presenterId === null || item.hasDocument) return false;
  return !item.closed || readsClosed;
}

/** The mark an item shows on the agenda and in the pack: null unless it waits for its paper. */
export function paperDueOf(
  meeting: PapersDueMeeting,
  item: PapersDueItem,
  readsClosed: boolean,
  now: Date,
): PaperDue | null {
  if (!waitsForPaper(meeting, item, readsClosed, now) || meeting.papersDueOn === null) return null;
  return {
    dueOn: meeting.papersDueOn,
    late: paperLate(meeting.papersDueOn, meeting.timeZone, now),
  };
}

/** The day `days` days before `day`. */
function daysBefore(day: string, days: number): string {
  let on = day;
  for (let step = 0; step < days; step += 1) on = dayBefore(on);
  return on;
}

/** Whether Your day lists an item waiting for its paper: from a week before the deadline on. */
export function listsPaperDue(dueOn: string, timeZone: string, now: Date): boolean {
  return dayIn(now, timeZone) >= daysBefore(dueOn, PAPERS_DUE_AHEAD_DAYS);
}

/** Whether the reminder goes at `now`: on the day before the deadline, in the meeting's zone. */
export function remindsPaperDue(dueOn: string, timeZone: string, now: Date): boolean {
  return dayIn(now, timeZone) === dayBefore(dueOn);
}

/**
 * The one name of the reminder for one item and one deadline: its
 * presenter is told once however often the sweep runs or the worker
 * restarts; a deadline moved to another day is a new one, told once more.
 */
export function paperDueKey(itemId: string, dueOn: string): string {
  return `agenda_item:${itemId}:paper_due:${dueOn}`;
}
