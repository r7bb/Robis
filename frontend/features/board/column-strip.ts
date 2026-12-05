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
