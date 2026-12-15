/**
 * An inbox entry swiped with a finger, as mail apps have it: right marks it
 * done, left snoozes it. The row follows the finger, slowing past the point
 * that counts so it is felt; let go there, it acts, short of it, it springs
 * back. No React, so it is tested alone; which way a finger is going is
 * swipe-away.ts's `swipeIntent`.
 */

import { swipeIntent } from './swipe-away.ts';

/** How far either way a row has to be pulled to act. */
export const TRIAGE_PX = 72;
/** The furthest a row moves, however far the finger goes. */
const PULL_MAX_PX = 120;
/** Past the point that counts the row moves this much for each pixel the finger does. */
const PAST_RATE = 0.35;

export type SwipeTriage = 'done' | 'snooze';

/** What a row let go `dx` pixels sideways (right is positive) does, if anything. */
export function triageFor(dx: number): SwipeTriage | null {
  if (dx >= TRIAGE_PX) return 'done';
  if (dx <= -TRIAGE_PX) return 'snooze';
  return null;
}

/** Where the row sits for a finger `dx` pixels sideways. */
export function triagePull(dx: number): number {
  const along = Math.abs(dx);
  const pulled =
    along <= TRIAGE_PX ? along : Math.min(PULL_MAX_PX, TRIAGE_PX + (along - TRIAGE_PX) * PAST_RATE);
  return Math.sign(dx) * pulled;
}

/** Whether a finger that moved (dx, dy) is swiping a row either way, scrolling, or not yet decided. */
export function triageIntent(dx: number, dy: number): ReturnType<typeof swipeIntent> {
  return swipeIntent(Math.abs(dx), dy);
}
