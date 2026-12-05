/**
 * A sheet swiped back towards its edge with a finger (the issue peek, the
 * chat and Sapha on the right of a phone, the menu on its left, a held
 * card's menu at its bottom): it follows the finger, and let go far
 * enough, or flicked, it closes; otherwise it springs back.
 */

/** The side of the screen a sheet came in from, and goes back to. */
export type SwipeEdge = 'left' | 'right' | 'bottom';

/** How far, as a share of the sheet's size towards its edge, a slow swipe has to go to close it. */
export const AWAY_SHARE = 0.33;
/** How fast a flick has to be, in pixels a millisecond, to close it however short. */
export const FLICK_SPEED = 0.6;
/** How far a finger moves before its direction is decided. */
export const DECIDE_PX = 10;

/**
 * What a finger that has moved `along` towards the edge, and `across` it,
 * is doing: not decided yet, swiping the sheet, or something else.
 */
export function swipeIntent(along: number, across: number): 'undecided' | 'swipe' | 'other' {
  if (Math.hypot(along, across) < DECIDE_PX) return 'undecided';
  // Towards the edge, and well more that way than across: a scroll stays a scroll.
  return along > 0 && Math.abs(along) > Math.abs(across) * 1.5 ? 'swipe' : 'other';
}

/** A finger's move (dx, dy), as how far it went towards `edge` and how far across. */
export function alongEdge(
  dx: number,
  dy: number,
  edge: SwipeEdge,
): { along: number; across: number } {
  if (edge === 'bottom') return { along: dy, across: dx };
  return { along: edge === 'left' ? -dx : dx, across: dy };
}

/** Whether a swipe let go `along` towards its edge, after `ms`, on a sheet `size` deep that way, closes it. */
export function swipeCloses(along: number, ms: number, size: number): boolean {
  if (along <= 0) return false;
  return along >= size * AWAY_SHARE || along / Math.max(ms, 1) >= FLICK_SPEED;
}
