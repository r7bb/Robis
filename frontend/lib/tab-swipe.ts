import { type AppTab, tabBeside } from './app-tabs.ts';
import { FLICK_SPEED, swipeIntent } from './swipe-away.ts';

/**
 * A finger swiping across a phone's screen between its five screens: the
 * page follows it, and let go far enough, or flicked, the next or previous
 * screen comes in. Past the first, the menu opens, as the edge an app's
 * drawer lives on; past the last, it springs back.
 */

/** How far across the screen, as a share of its width, a slow swipe goes before it moves on. */
const TURN_SHARE = 0.25;

/**
 * A screen that is not one of the five (an issue, a thread, a document,
 * Calendar and the rest), swiped right from anywhere on it: far enough, or
 * flicked, it goes back, as an app's pushed screen does. Leftwards is not
 * a swipe there at all, and is left to scroll.
 */
export function backSwipeIntent(dx: number, dy: number): 'undecided' | 'swipe' | 'other' {
  const intent = swipeIntent(Math.abs(dx), dy);
  return intent === 'swipe' && dx < 0 ? 'other' : intent;
}

/** Whether a swipe right let go after `dx` over `ms`, on a screen `width` wide, goes back. */
export function backSwipeOutcome(dx: number, ms: number, width: number): 'back' | null {
  if (dx <= 0) return null;
  const far = dx >= width * TURN_SHARE;
  const quick = dx / Math.max(ms, 1) >= FLICK_SPEED;
  return far || quick ? 'back' : null;
}

/** Whether a finger that has moved (dx, dy) is swiping across, scrolling, or not decided yet. */
export function tabSwipeIntent(dx: number, dy: number): 'undecided' | 'swipe' | 'other' {
  return swipeIntent(Math.abs(dx), dy);
}

/** Where a swipe let go after moving `dx` (right is positive) over `ms`, on a screen `width` wide, takes you. */
export function tabSwipeOutcome(
  dx: number,
  ms: number,
  width: number,
  tab: AppTab,
  order?: readonly AppTab[],
): 'next' | 'previous' | 'drawer' | null {
  const far = Math.abs(dx) >= width * TURN_SHARE;
  const quick = Math.abs(dx) / Math.max(ms, 1) >= FLICK_SPEED;
  if (dx === 0 || !(far || quick)) return null;
  if (dx < 0) return tabBeside(tab, 'next', order) ? 'next' : null;
  return tabBeside(tab, 'previous', order) ? 'previous' : 'drawer';
}
