import { DOCUMENT_DEPTH_MAX } from './limits.ts';

/**
 * Documents inside documents, worked out from the flat list the API gives.
 * The server holds the same rules (same workspace, never inside itself or
 * one of its own pages, at most DOCUMENT_DEPTH_MAX levels); these let the
 * page show the trail and offer only the moves the server would take.
 *
 * Every walk here is bounded and remembers where it has been, so a list
 * that somehow holds a loop still ends.
 */

/** What the tree needs of a document. */
export type TreeDocument = { id: string; parentId: string | null };

/** A document in reading order, with how far in it sits: 0 at the top level. */
export type PlacedDocument<T extends TreeDocument> = { document: T; depth: number };

function byId<T extends TreeDocument>(documents: readonly T[]): Map<string, T> {
  return new Map(documents.map((document) => [document.id, document]));
}

/**
 * The documents above `id`, the top one first and its own parent last.
 * Empty at the top level, or when `id` is not in the list. A parent that
 * is missing from the list ends the trail there.
 */
export function ancestorTrail<T extends TreeDocument>(documents: readonly T[], id: string): T[] {
  const index = byId(documents);
  const trail: T[] = [];
  const seen = new Set<string>([id]);
  let parentId = index.get(id)?.parentId ?? null;
  while (parentId !== null && !seen.has(parentId)) {
    const parent = index.get(parentId);
    if (!parent) break;
    seen.add(parentId);
    trail.push(parent);
    parentId = parent.parentId;
  }
  return trail.reverse();
}

/** The documents directly inside `id`, in the list's order. */
export function childrenOf<T extends TreeDocument>(documents: readonly T[], id: string): T[] {
  return documents.filter((document) => document.parentId === id && document.id !== id);
}

/** True when putting `id` inside `parentId` would make a loop: itself, or one of its own pages. */
export function wouldCycle(documents: readonly TreeDocument[], id: string, parentId: string) {
  if (parentId === id) return true;
  return ancestorTrail(documents, parentId).some((ancestor) => ancestor.id === id);
}

/** The level `id` sits at: 1 at the top level. */
function levelOf(documents: readonly TreeDocument[], id: string): number {
  return ancestorTrail(documents, id).length + 1;
}

/** How many levels `id` and the pages inside it span: 1 with none inside. */
function heightOf(documents: readonly TreeDocument[], id: string): number {
  let height = 0;
  let level = [id];
  const seen = new Set<string>();
  while (level.length > 0 && height <= DOCUMENT_DEPTH_MAX) {
    for (const each of level) seen.add(each);
    height += 1;
    const inLevel = new Set(level);
    level = documents
      .filter((document) => document.parentId !== null && inLevel.has(document.parentId))
      .map((document) => document.id)
      .filter((child) => !seen.has(child));
  }
  return height;
}

/**
 * Whether `id`, with every page inside it, may move inside `parentId`
 * (null: to the top level, always allowed): never into itself or one of
 * its own pages, and never past DOCUMENT_DEPTH_MAX levels.
 */
export function canMoveInside(
  documents: readonly TreeDocument[],
  id: string,
  parentId: string | null,
): boolean {
  if (parentId === null) return true;
  if (wouldCycle(documents, id, parentId)) return false;
  return levelOf(documents, parentId) + heightOf(documents, id) <= DOCUMENT_DEPTH_MAX;
}

/** Whether a new page can start inside `parentId` without going too deep. */
export function canStartInside(documents: readonly TreeDocument[], parentId: string): boolean {
  return levelOf(documents, parentId) < DOCUMENT_DEPTH_MAX;
}

/**
 * The list in reading order: each top-level document followed by the pages
 * inside it, and theirs, keeping the list's own order at every level. A
 * document whose parent is not in the list counts as top level, so every
 * document appears exactly once.
 */
export function documentTree<T extends TreeDocument>(documents: readonly T[]): PlacedDocument<T>[] {
  const index = byId(documents);
  const placed: PlacedDocument<T>[] = [];
  const seen = new Set<string>();

  const visit = (document: T, depth: number) => {
    if (seen.has(document.id)) return;
    seen.add(document.id);
    placed.push({ document, depth });
    for (const child of childrenOf(documents, document.id)) visit(child, depth + 1);
  };

  for (const document of documents) {
    const parentKnown = document.parentId !== null && index.has(document.parentId);
    if (!parentKnown) visit(document, 0);
  }
  // Whatever is left sits in a loop with no way in from the top: shown at the top level.
  for (const document of documents) visit(document, 0);
  return placed;
}
