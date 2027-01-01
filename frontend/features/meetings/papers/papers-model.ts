import { mayResendPapers, papersSendableAgainAt } from '@robis/shared';

/**
 * A meeting's papers without React: the list an editor builds before
 * saving it, and how a paper's reads are put. Every change returns a new
 * list; none changes the one it is given.
 */

/** A paper as the editor's list holds it. */
export type ChosenPaper = { documentId: string; title: string };

/** A document the editor may pick from. */
export type PickableDocument = { id: string; title: string; draft: boolean };

/** The most documents the search shows at once. */
export const MATCHES_SHOWN = 8;

/** The list with the paper at `index` moved one place up (-1) or down (+1); as it was at an end. */
export function movePaper<T>(list: readonly T[], index: number, step: -1 | 1): T[] {
  const to = index + step;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const moved = [...list];
  [moved[index], moved[to]] = [moved[to]!, moved[index]!];
  return moved;
}

/** The list with a paper added at its end, unless already there or full. */
export function withPaper(
  list: readonly ChosenPaper[],
  paper: ChosenPaper,
  max: number,
): ChosenPaper[] {
  if (list.length >= max || list.some((one) => one.documentId === paper.documentId)) {
    return [...list];
  }
  return [...list, paper];
}

/**
 * The documents linked on the agenda's items, in agenda order and each
 * once, that are not chosen yet: an item with no document, or one the
 * reader may not open (the agenda gives those as null), adds nothing.
 */
export function agendaPapersToAdd(
  chosen: readonly ChosenPaper[],
  items: readonly { document: { id: string; title: string } | null }[],
): ChosenPaper[] {
  const taken = new Set(chosen.map((paper) => paper.documentId));
  return items.flatMap(({ document }) => {
    if (!document || taken.has(document.id)) return [];
    taken.add(document.id);
    return [{ documentId: document.id, title: document.title }];
  });
}

/** The list with these added after it, in order, up to the most a meeting may have. */
export function withPapers(
  list: readonly ChosenPaper[],
  papers: readonly ChosenPaper[],
  max: number,
): ChosenPaper[] {
  return papers.reduce<ChosenPaper[]>((next, paper) => withPaper(next, paper, max), [...list]);
}

/** The list without a paper. */
export function withoutPaper(list: readonly ChosenPaper[], documentId: string): ChosenPaper[] {
  return list.filter((one) => one.documentId !== documentId);
}

/**
 * The published documents whose title holds the words searched for (any
 * case), leaving out those already chosen, at most `MATCHES_SHOWN`.
 */
export function matchingDocuments(
  documents: readonly PickableDocument[],
  query: string,
  chosen: readonly ChosenPaper[],
): PickableDocument[] {
  const words = query.trim().toLocaleLowerCase();
  const taken = new Set(chosen.map((one) => one.documentId));
  return documents
    .filter((doc) => !doc.draft && !taken.has(doc.id))
    .filter((doc) => words === '' || doc.title.toLocaleLowerCase().includes(words))
    .slice(0, MATCHES_SHOWN);
}

/**
 * How a paper's reads are put: "n of m read" against the people asked to
 * the meeting, or just "n read" when there is nobody to count against or
 * more read it than were asked.
 */
export type ReadLine =
  | { kind: 'share'; read: number; total: number }
  | { kind: 'count'; read: number };

export function readLine(readCount: number, attendeeCount: number): ReadLine {
  if (attendeeCount <= 0 || readCount > attendeeCount) return { kind: 'count', read: readCount };
  return { kind: 'share', read: readCount, total: attendeeCount };
}

/** A paper as far as your own note on it goes. */
type NotedPaper = { documentId: string; myNote: string | null; myNoteShared: boolean };

/** Your note as the server last saved it: its words (null for none) and whether it is shared. */
export type SavedNote = { note: string | null; shared: boolean };

/** The papers with your saved note on one put in place of the old; the list given is left as it was. */
export function withMyNote<T extends NotedPaper>(
  papers: readonly T[],
  documentId: string,
  saved: { myNote: string | null; shared: boolean },
): T[] {
  return papers.map((paper) =>
    paper.documentId === documentId
      ? { ...paper, myNote: saved.myNote, myNoteShared: saved.shared }
      : paper,
  );
}

/**
 * Whether there is anything to save: new words (blank clears a note), or
 * the same words with sharing turned on or off. Sharing nothing is nothing.
 */
export function noteChanged(draft: { text: string; shared: boolean }, saved: SavedNote): boolean {
  const text = draft.text.trim();
  if (text !== (saved.note ?? '')) return true;
  return text !== '' && draft.shared !== saved.shared;
}

/** Unticking Share on a note already shared makes it private at once, without waiting for Save. */
export function unshareAtOnce(saved: SavedNote, checked: boolean): boolean {
  return saved.note !== null && saved.shared && !checked;
}

/** How near the end the characters left are shown. */
export const NOTE_LEFT_SHOWN_FROM = 400;

/** The characters left in a note, once few enough to be worth showing; null before then. */
export function noteCharsLeft(length: number, max: number): number | null {
  const left = Math.max(0, max - length);
  return left <= NOTE_LEFT_SHOWN_FROM ? left : null;
}

/** What the Papers panel offers for sending the papers to the people asked. */
export type SendState =
  | { kind: 'hidden' }
  | { kind: 'send'; again: boolean }
  | { kind: 'wait'; until: Date };

/** As much of the papers' answer as sending them turns on. */
type SendableAnswer = {
  canSend: boolean;
  papers: readonly unknown[];
  papersSentAt: string | null;
  meeting: { canceled: boolean; lastStartsAt: string };
};

/**
 * Send the papers, or Send them again once sent, for whoever may: only
 * while the meeting has papers, stands and has not started. Within a day
 * of the last sending, the time they may go again instead.
 */
export function sendState(answer: SendableAnswer, now: Date): SendState {
  const started = Date.parse(answer.meeting.lastStartsAt) <= now.getTime();
  if (!answer.canSend || answer.papers.length === 0 || answer.meeting.canceled || started) {
    return { kind: 'hidden' };
  }
  const sentAt = answer.papersSentAt ? new Date(answer.papersSentAt) : null;
  const until = papersSendableAgainAt(sentAt);
  if (until && !mayResendPapers(sentAt, now)) return { kind: 'wait', until };
  return { kind: 'send', again: sentAt !== null };
}
