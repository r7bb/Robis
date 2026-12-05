/**
 * A side sheet swiped back towards its edge with a finger (the issue peek
 * on a phone): it follows the finger, and let go far enough, or flicked,
 * it closes; otherwise it springs back.
 */

/** How far, as a share of the sheet's width, a slow swipe has to go to close it. */
export const AWAY_SHARE = 0.33;
/** How fast a flick has to be, in pixels a millisecond, to close it however short. */
export const FLICK_SPEED = 0.6;
/** How far a finger moves before its direction is decided. */
export const DECIDE_PX = 10;

/** What a finger that has moved (dx, dy) is doing: not decided yet, swiping the sheet, or something else. */
export function swipeIntent(dx: number, dy: number): 'undecided' | 'swipe' | 'other' {
  if (Math.hypot(dx, dy) < DECIDE_PX) return 'undecided';
  // Towards the edge, and more across than down: a scroll stays a scroll.
  return dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.5 ? 'swipe' : 'other';
}

/** Whether a swipe let go `dx` along, after `ms`, on a sheet `width` wide, closes it. */
export function swipeCloses(dx: number, ms: number, width: number): boolean {
  if (dx <= 0) return false;
  return dx >= width * AWAY_SHARE || dx / Math.max(ms, 1) >= FLICK_SPEED;
}
