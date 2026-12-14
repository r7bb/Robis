import type { IssueStatus } from '@robis/shared';

/**
 * How a board's columns and cards are drawn (project-board.tsx), and the
 * small counts it needs, kept apart so the board itself stays readable.
 */

/**
 * The row of columns. On a phone it scrolls sideways within itself, from
 * the page's edge, a column at a time; while a card is carried it does not
 * snap, so the board can scroll smoothly under the finger near an edge.
 */
export function columnsClass(carrying: boolean): string {
  return [
    'mt-6 grid grid-flow-col auto-cols-[85%] gap-3 overflow-x-auto overscroll-x-contain -mx-6 px-6 scroll-px-6 pb-2',
    carrying ? '' : 'snap-x snap-mandatory',
    'md:mx-0 md:auto-cols-[minmax(11.5rem,1fr)] md:gap-4 md:overflow-visible md:px-0 md:pb-0 md:snap-none',
  ].join(' ');
}

/** A column, lit while a dragged card is over it. */
export function columnClass(lit: boolean): string {
  return [
    'board-column snap-start flex flex-col rounded-lg border p-3 transition-colors duration-[var(--micro)] ease-[var(--ease)]',
    lit ? 'border-accent/50 bg-accent/10' : 'border-line bg-raised/50',
  ].join(' ');
}

/** A card: amber edged while it waits to sync, and as the drag has it. */
export function cardClass(pending: boolean | undefined, dragState: string): string {
  return [
    'board-card group rounded-md border bg-raised p-3 outline-none transition-[opacity,box-shadow,transform] duration-[var(--micro)] ease-[var(--ease)] focus-visible:ring-2 focus-visible:ring-accent-soft',
    pending ? 'border-amber-500/40' : 'border-line',
    dragState,
  ].join(' ');
}

/** How many cards each column shows, for the column names above them on a phone. */
export function countByStatus(cards: readonly { status: IssueStatus }[]): Map<IssueStatus, number> {
  const counts = new Map<IssueStatus, number>();
  for (const card of cards) counts.set(card.status, (counts.get(card.status) ?? 0) + 1);
  return counts;
}

/** Whether cards may be moved: by people who can edit, on a board ordered by hand. */
export function canMoveCards(canEdit: boolean, manual: boolean): boolean {
  return canEdit && manual;
}
