import type { Repeating } from './calendar.ts';
import { lastMeetingStart } from './meeting-papers.ts';

/**
 * A presenter's own paper: the person who brings an agenda item links the
 * document it rests on, changes it, or takes it off, without waiting for
 * the meeting's organiser. No React and no database, so the API and the
 * agenda card share one reading of who may.
 *
 * The item's presenter may, and so may whoever sets the agenda (the
 * meeting's organiser, or an admin); never an agent. A closed session item
 * only for someone who reads it in full (members and up), so a guest never
 * touches one, nor learns whether they present it. Never for a meeting
 * called off or started: for a weekly meeting, once its last week has, as
 * its papers and its deadline read it.
 */

/** Why someone may not set an item's paper, in the order it is asked. */
export type OwnPaperRefusal =
  | 'agent'
  | 'closed_needs_member'
  | 'not_presenter'
  | 'meeting_canceled'
  | 'meeting_started';

/** Who asks: their id, whether an agent, whether they set the agenda, and whether they read closed items. */
export type OwnPaperAsker = {
  id: string;
  agent: boolean;
  /** Sets the meeting's agenda: its organiser, or an admin. */
  manages: boolean;
  /** Reads closed session items in full (`readsClosedSession`). */
  readsClosed: boolean;
};

/** The item as the rule reads it. */
export type OwnPaperItem = { presenterId: string | null; closed: boolean };

/** The meeting as the rule reads it. */
export type OwnPaperMeeting = Repeating & { canceled: boolean };

/** Why the asker may not set this item's paper at `now`, or null when they may. */
export function ownPaperRefusal(
  asker: OwnPaperAsker,
  item: OwnPaperItem,
  meeting: OwnPaperMeeting,
  now: Date,
): OwnPaperRefusal | null {
  if (asker.agent) return 'agent';
  // Before whose item it is, so a guest learns nothing about a closed one.
  if (item.closed && !asker.readsClosed) return 'closed_needs_member';
  if (!asker.manages && item.presenterId !== asker.id) return 'not_presenter';
  if (meeting.canceled) return 'meeting_canceled';
  if (lastMeetingStart(meeting).getTime() <= now.getTime()) return 'meeting_started';
  return null;
}

/**
 * Whether the agenda card offers this reader Add your paper on an item:
 * only to its presenter, where the rule lets them. Whoever sets the agenda
 * has Edit agenda for the same.
 */
export function offersOwnPaper(
  reader: Omit<OwnPaperAsker, 'manages'>,
  item: OwnPaperItem,
  meeting: OwnPaperMeeting,
  now: Date,
): boolean {
  if (item.presenterId === null || item.presenterId !== reader.id) return false;
  return ownPaperRefusal({ ...reader, manages: false }, item, meeting, now) === null;
}

/**
 * The one name of the organiser's notice that a paper was added to an
 * item: told once for the item, however often it is linked again or
 * changed, so a run of changes cannot fill their inbox.
 */
export function paperAddedKey(itemId: string): string {
  return `agenda_item:${itemId}:paper_added`;
}
