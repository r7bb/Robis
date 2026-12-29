import { documentTree, type PlacedDocument, type TreeDocument } from '@robis/shared';

type Listed = TreeDocument & { ownerSeatId: string | null };

/** The rail's docs: those listed in its tree, and how many fold into one Seats row. */
export type RailDocuments<T extends Listed> = {
  placed: PlacedDocument<T>[];
  /** Documents a seat owns, and the pages inside them, left out of the tree. */
  folded: ReadonlySet<string>;
};

/** Whether this document, or one it sits inside, is owned by a seat. */
function insideSeatDocument<T extends Listed>(document: T, index: ReadonlyMap<string, T>): boolean {
  const seen = new Set<string>();
  let at: T | undefined = document;
  while (at && !seen.has(at.id)) {
    if (at.ownerSeatId !== null) return true;
    seen.add(at.id);
    at = at.parentId === null ? undefined : index.get(at.parentId);
  }
  return false;
}

/**
 * The docs in the rail. Where seats are on, what a seat owns (its binder
 * first of all) and the pages inside it fold into one row that opens the
 * Seats page, so a template's seven binders do not bury the group's own
 * documents. Where seats are off, every document is listed as before, so
 * nothing becomes hard to find.
 */
export function railDocuments<T extends Listed>(
  rows: readonly T[],
  foldSeats: boolean,
): RailDocuments<T> {
  if (!foldSeats) return { placed: documentTree(rows), folded: new Set() };
  const index = new Map(rows.map((row) => [row.id, row]));
  const folded = new Set(rows.filter((row) => insideSeatDocument(row, index)).map((row) => row.id));
  return { placed: documentTree(rows.filter((row) => !folded.has(row.id))), folded };
}
