import type { WelcomeBrief } from './http/welcome-brief.ts';

/**
 * A welcome brief (X2): for someone new to a workspace or to a seat, what
 * the record already says, as links, not prose. The decisions in force and
 * the dissent recorded on them, the open work on the boards they can see,
 * the meetings coming up, the documents most people keep close, who holds
 * which seat, and for a seat holder their seat's binder and what it owns.
 *
 * Nothing here decides who may read what: the API reads every part through
 * the same checks as the rest of Robis (`board-access.ts`), and this file
 * only shapes what came back. The optional summary on top is made from
 * these items alone (`briefSnippets`), so it can say nothing the reader
 * could not already open.
 */

/** Decisions in force the brief lists, newest decided first. */
export const BRIEF_DECISIONS = 10;
/** Boards with open work the brief lists, the busiest first. */
export const BRIEF_BOARDS = 8;
/** Meetings to come the brief lists, soonest first. */
export const BRIEF_MEETINGS = 5;
/** Key documents the brief lists. */
export const BRIEF_DOCUMENTS = 5;
/** Of each kind a seat owns, the most the brief lists. */
export const BRIEF_OWNED = 10;
/** Days from the start of a term that it counts as new, and its seat page offers the brief. */
export const BRIEF_TERM_NEW_DAYS = 30;

const DAY_MS = 86_400_000;

const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * Whether a term is new on `today` (a UTC calendar day): not over yet, and
 * either still to start or started fewer than `BRIEF_TERM_NEW_DAYS` ago.
 */
export function seatTermIsNew(term: { startsOn: string; endsOn: string }, today: string): boolean {
  if (term.endsOn < today) return false;
  if (term.startsOn >= today) return true;
  return dayStart(today) - dayStart(term.startsOn) < BRIEF_TERM_NEW_DAYS * DAY_MS;
}

type Candidate = { id: string; favourites: number; updatedAt: Date | string };

const timeOf = (at: Date | string) => (at instanceof Date ? at.getTime() : Date.parse(at));

/**
 * The key documents: those most people keep as a favourite, then the most
 * lately changed, leaving out what the brief already names elsewhere (the
 * charter, a seat's binder). At most `limit`.
 */
export function keyDocuments<T extends Candidate>(
  candidates: readonly T[],
  leaveOut: ReadonlySet<string>,
  limit = BRIEF_DOCUMENTS,
): T[] {
  return candidates
    .filter((doc) => !leaveOut.has(doc.id))
    .sort(
      (a, b) =>
        b.favourites - a.favourites ||
        timeOf(b.updatedAt) - timeOf(a.updatedAt) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}

/** One item of the brief as the optional summary reads it: its id, its part, a line. */
export type BriefSnippet = { id: string; author: string; text: string };

type Line = BriefSnippet;

/** A seat the reader holds, its binder and the open work it owns, as lines. */
function seatLines(seat: WelcomeBrief['mySeats'][number]): Line[] {
  return [
    { id: seat.id, author: 'Your seat', text: `${seat.name}, ${seat.startsOn} to ${seat.endsOn}` },
    ...(seat.binder ? [{ id: seat.binder.id, author: 'Binder', text: seat.binder.title }] : []),
    ...seat.owns.issues.map((issue) => ({
      id: issue.id,
      author: 'Seat issue',
      text: `${issue.key} ${issue.title}`,
    })),
    ...seat.owns.decisions.map((decision) => ({
      id: decision.id,
      author: 'Seat decision',
      text: `${decision.key} ${decision.title}`,
    })),
    ...seat.delegations.map((delegation) => ({
      id: delegation.id,
      author: 'Seat delegation',
      text: delegation.limit ? `${delegation.what}, ${delegation.limit}` : delegation.what,
    })),
  ];
}

/** The rest of the record the brief names, as lines, in the order the page shows it. */
function recordLines(brief: WelcomeBrief): Line[] {
  return [
    ...brief.decisions.map((decision) => ({
      id: decision.id,
      author: 'Decision in force',
      text: `${decision.key} ${decision.title}${
        decision.dissent > 0 ? ` (dissent recorded: ${decision.dissent})` : ''
      }`,
    })),
    ...brief.boards.map((board) => ({
      id: board.id,
      author: 'Board',
      text: `${board.name}: ${board.open} open, ${board.inProgress} in progress`,
    })),
    ...brief.meetings.map((meeting) => ({
      id: meeting.id,
      author: 'Meeting',
      text: `${meeting.title}, ${new Date(meeting.nextStartsAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    })),
    ...brief.documents.map((document) => ({
      id: document.id,
      author: 'Key document',
      text: document.title,
    })),
    ...brief.seats.map((seat) => ({
      id: seat.id,
      author: 'Seat',
      text: `${seat.name}: ${seat.holderName ?? 'vacant'}`,
    })),
  ];
}

/**
 * The brief's items as lines for the optional summary, each under its own
 * id so every point the summary makes links back to one of them. Only what
 * the brief holds goes in: the reader's own brief, already read as they
 * may read it. Titles and counts, never a document's or a decision's text.
 */
export function briefSnippets(brief: WelcomeBrief): BriefSnippet[] {
  const lines: Line[] = [
    ...(brief.charter
      ? [{ id: brief.charter.documentId, author: 'Charter', text: brief.charter.title }]
      : []),
    ...brief.mySeats.flatMap(seatLines),
    ...recordLines(brief),
  ];
  // One line per item, the first kept, so a seat that is also yours is not said twice.
  const seen = new Set<string>();
  return lines.filter((line) => {
    if (seen.has(line.id)) return false;
    seen.add(line.id);
    return true;
  });
}
