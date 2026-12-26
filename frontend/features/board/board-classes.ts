import type { IssueStatus } from '@robis/shared';

/**
 * How a board's columns and cards are drawn (project-board.tsx), and the
 * small counts it needs, kept apart so the board itself stays readable.
 */

/**
 * The row of columns. On a phone it scrolls sideways within itself, from
 * the page's edge, a column at a time; while a card is carried it does not
 * snap, so the board can scroll smoothly under the finger near an edge.
 * Wider, the columns share the width, and when they cannot all fit (the
 * chat panel open beside a board of five) the row still scrolls sideways
 * within itself: the page around it clips, so a row left to spill had its
 * last column cut off under the panel. A little room above and below keeps
 * a lifted card and its shadow whole.
 */
export function columnsClass(carrying: boolean): string {
  return [
    'mt-3 grid grid-flow-col auto-cols-[85%] gap-3 overflow-x-auto overscroll-x-contain -mx-4 px-4 scroll-px-4 pb-2 sm:-mx-6 sm:px-6 sm:scroll-px-6',
    carrying ? '' : 'snap-x snap-mandatory',
    'md:mx-0 md:mt-2 md:auto-cols-[minmax(10rem,1fr)] md:gap-3 md:px-0 md:pt-1 md:pb-2 md:snap-none',
  ].join(' ');
}

/**
 * A column: a quiet lane a shade off the page, so the cards on it are the
 * lifted things (docs/DESIGN.md). Lit while a dragged card is over it. The
 * pointer over it, or focus in it, brings out its options button.
 */
export function columnClass(lit: boolean): string {
  return [
    'board-column group/column snap-start flex flex-col rounded-xl border p-2 transition-colors duration-[var(--micro)] ease-[var(--ease)]',
    lit ? 'border-accent/50 bg-accent/10' : 'border-line/50 bg-raised/40',
  ].join(' ');
}

/**
 * A card: lifted off its lane, and a pixel higher under the pointer while
 * nothing is being carried (only where motion is welcome). Amber edged while
 * it waits to sync, and as the drag has it.
 */
export function cardClass(pending: boolean | undefined, dragState: string): string {
  return [
    'board-card group rounded-lg border bg-raised px-2.5 py-2 shadow-card outline-none transition-[opacity,box-shadow,border-color,transform] duration-[var(--micro)] ease-[var(--ease)] focus-visible:ring-2 focus-visible:ring-accent-soft',
    pending ? 'border-amber-500/40' : 'border-line/80 hover:border-muted/40',
    dragState || 'motion-safe:hover:-translate-y-px',
  ].join(' ');
}

/**
 * A quiet text button in a row of them (the board's actions, the cycle
 * line). Its words sit 6px in from its edges, so a row of them is pulled
 * out by the same (`ROW_OF_TOOLS`) and the first word lines up with the
 * text above. On a phone it is a thumb's height; wider, it is as tight as
 * the words.
 */
export const TOOL_BUTTON =
  'inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded px-1.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft disabled:opacity-50 sm:min-h-7';

/** A row of `TOOL_BUTTON`s, pulled out by their padding so their words line up with the text around. */
export const ROW_OF_TOOLS = '-mx-1.5 flex flex-wrap items-center gap-x-1';

/**
 * A solid accent button that cannot be pressed yet (Add issue with no
 * title) reads as quiet, not as a faded block of colour: the surface, a
 * hairline and faint words.
 */
export const SOLID_DISABLED =
  'disabled:cursor-not-allowed disabled:bg-surface disabled:text-faint disabled:ring-1 disabled:ring-inset disabled:ring-line disabled:hover:bg-surface';

/**
 * How many cards each column shows, for the column names above them on a
 * phone: by status, or by the column `keyOf` puts each card in.
 */
export function countByStatus<C extends { status: IssueStatus }>(
  cards: readonly C[],
  keyOf: (card: C) => string = (card) => card.status,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const card of cards) counts.set(keyOf(card), (counts.get(keyOf(card)) ?? 0) + 1);
  return counts;
}

/** Whether cards may be moved: by people who can edit, on a board ordered by hand. */
export function canMoveCards(canEdit: boolean, manual: boolean): boolean {
  return canEdit && manual;
}

/**
 * The cards J, K, H and L step through, column by column as drawn, a folded
 * column's left out. Shown as a table or a timeline, `order` is every issue
 * top to bottom, as one column.
 */
export function keyColumns<C extends { id: string; status: IssueStatus }>(
  columns: readonly string[],
  folded: readonly string[],
  cards: readonly C[],
  order: readonly string[] | null,
  keyOf: (card: C) => string = (card) => card.status,
): (readonly string[])[] {
  if (order) return [order];
  return columns.map((column) =>
    folded.includes(column) ? [] : cards.filter((c) => keyOf(c) === column).map((c) => c.id),
  );
}

/**
 * Every control in the bar is one height: a thumb's on a phone, where a
 * drop-down's words are 16px (globals.css) and the pills' are near it;
 * wider, the tight 32px with small words.
 */
export const FIELD_CLASS =
  'h-11 w-full min-w-0 truncate rounded-md border border-line bg-surface px-2 py-1 text-sm text-muted outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:text-xs';
