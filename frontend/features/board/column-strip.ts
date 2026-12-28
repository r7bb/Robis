/**
 * A board's columns on a phone (project-board.tsx): side by side in a strip
 * that scrolls a column at a time. Which one is in view, and where to
 * scroll to show one, from the strip's scroll and a column's step (its
 * width and the gap after it).
 */

/** The column in view with the strip scrolled `scrollLeft` along. */
export function columnAt(scrollLeft: number, step: number, count: number): number {
  if (step <= 0 || count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(scrollLeft / step)));
}

/** Where to scroll the strip to bring column `index` into view. */
export function scrollFor(index: number, step: number): number {
  return Math.max(0, index) * step;
}

/** A pixel or two of rounding at a column's start is not another column. */
const ROUNDING = 2;

/**
 * Where an arrow at a wide board's edge scrolls the strip (column-arrows.tsx):
 * forward, to the start of the next column past the left edge; back, to the
 * start of the column before the one there. `starts` are where each column
 * begins along the strip, in order. The browser stops it at either end.
 */
export function columnScrollTarget(
  starts: readonly number[],
  scrollLeft: number,
  forward: boolean,
): number {
  if (forward) return starts.find((start) => start > scrollLeft + ROUNDING) ?? scrollLeft;
  return starts.filter((start) => start < scrollLeft - ROUNDING).at(-1) ?? 0;
}

/** Whether the tabs naming each column show above the strip: from two columns. */
export function showsColumnJump(columns: number): boolean {
  return columns >= 2;
}

/**
 * A column's heading row. On a phone, with the tabs above already naming
 * each column and its count, the heading would say it twice and push the
 * first card down, so it is left to screen readers (still a heading to
 * move by). A column with a limit keeps it: the tabs do not show the limit.
 */
export function columnHeadClass(at: { columns: number; limited: boolean }): string {
  const base = 'flex h-6 items-center justify-between gap-2 px-0.5';
  return showsColumnJump(at.columns) && !at.limited
    ? `${base} [@media(max-width:767px)]:sr-only`
    : base;
}

/**
 * The address key naming the column a phone board shows, as `view=` names
 * the view: `column=IN_PROGRESS`, so a link or Back opens on the same one.
 */
export const COLUMN_PARAM = 'column';

/**
 * Which column a phone board opens on, by index: the one asked for (the
 * address, or where this browser left it), when the board has it; else the
 * first holding your own open work; else the first with open work; else
 * the first with any card; else the first. Never an empty column while
 * cards wait off to the right (UI review, finding 6).
 */
export function openingColumn(
  columns: readonly { key: string; closed: boolean }[],
  cards: readonly { column: string; mine: boolean }[],
  asked: readonly (string | null)[] = [],
): number {
  for (const key of asked) {
    const at = key ? columns.findIndex((column) => column.key === key) : -1;
    if (at >= 0) return at;
  }
  const holding = (wanted: (card: { column: string; mine: boolean }) => boolean, open: boolean) =>
    columns.findIndex(
      (column) =>
        (!open || !column.closed) &&
        cards.some((card) => card.column === column.key && wanted(card)),
    );
  for (const [wanted, open] of [
    [(card: { mine: boolean }) => card.mine, true],
    [() => true, true],
    [() => true, false],
  ] as const) {
    const at = holding(wanted, open);
    if (at >= 0) return at;
  }
  return 0;
}

/**
 * Whether the phone board should pick its opening column now. The board
 * first paints from this browser's own store, which is empty on a first
 * visit, and the cards follow from the server a moment later; picking on
 * that empty paint would settle on To do for good (UI review 3, finding 1).
 * So it waits for cards, unless a column is asked for, and never moves a
 * strip the person has already swiped.
 */
export function openingDue(at: {
  ready: boolean;
  opened: boolean;
  cards: number;
  asked: boolean;
  moved: boolean;
}): boolean {
  if (!at.ready || at.opened || at.moved) return false;
  return at.asked || at.cards > 0;
}

type Shelf = Pick<Storage, 'getItem' | 'setItem'>;
const SHELF_PREFIX = 'robis:board-column:';

/** The column this browser last showed on a board, for this session; null for none or no storage. */
export function keptColumn(shelf: Shelf | null, projectId: string): string | null {
  try {
    return shelf?.getItem(SHELF_PREFIX + projectId) || null;
  } catch {
    return null;
  }
}

/** Keep the column shown; storage refused (private browsing) costs only the convenience. */
export function keepColumn(shelf: Shelf | null, projectId: string, key: string): void {
  try {
    shelf?.setItem(SHELF_PREFIX + projectId, key);
  } catch {
    // Nowhere to keep it: the board opens on the column its cards suggest next time.
  }
}
