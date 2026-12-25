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
