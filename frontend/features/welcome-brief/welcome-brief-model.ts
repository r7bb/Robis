import { seatPath, seatTermIsNew, seatToday, type WelcomeBrief } from '@robis/shared';
import { boardHref, documentHref, issueHref } from '../../lib/links.ts';
import { decisionHref } from '../decisions/decision-model.ts';

/**
 * The welcome brief's page without React (X2): where each item links to,
 * so a point in the optional summary can link to the items it came from,
 * and whether a seat's page offers the brief to the person looking at it.
 */

/** The brief's own page. */
export const welcomeBriefHref = (workspaceId: string) => `/workspaces/${workspaceId}/welcome-brief`;

/** A meeting on the Meetings page, where it is found by its anchor. */
export const meetingHref = (workspaceId: string, meetingId: string) =>
  `/workspaces/${workspaceId}/meetings#meeting-${meetingId}`;

/** Every item of the brief by id, with where it links to. */
export function briefHrefs(workspaceId: string, brief: WelcomeBrief): Map<string, string> {
  const hrefs = new Map<string, string>();
  const document = (id: string) => hrefs.set(id, documentHref(workspaceId, id));
  const decision = (id: string) => hrefs.set(id, decisionHref(workspaceId, id));
  if (brief.charter) document(brief.charter.documentId);
  for (const seat of brief.mySeats) {
    hrefs.set(seat.id, seatPath(workspaceId, seat.id));
    if (seat.binder) document(seat.binder.id);
    for (const issue of seat.owns.issues) hrefs.set(issue.id, issueHref(workspaceId, issue.id));
    for (const owned of seat.owns.decisions) decision(owned.id);
    for (const owned of seat.owns.documents) document(owned.id);
  }
  for (const item of brief.decisions) decision(item.id);
  for (const board of brief.boards) hrefs.set(board.id, boardHref(workspaceId, board.id));
  for (const meeting of brief.meetings) hrefs.set(meeting.id, meetingHref(workspaceId, meeting.id));
  for (const item of brief.documents) document(item.id);
  for (const seat of brief.seats) hrefs.set(seat.id, seatPath(workspaceId, seat.id));
  return hrefs;
}

/**
 * Whether a seat's page offers the brief to this person: they hold the
 * seat now, or are about to, and the term is new.
 */
export function seatOffersBrief(
  terms: readonly { userId: string | null; startsOn: string; endsOn: string; state: string }[],
  me: string | null,
  today: string = seatToday(),
): boolean {
  if (!me) return false;
  return terms.some(
    (term) =>
      term.userId === me &&
      (term.state === 'current' || term.state === 'upcoming') &&
      seatTermIsNew(term, today),
  );
}
