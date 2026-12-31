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
