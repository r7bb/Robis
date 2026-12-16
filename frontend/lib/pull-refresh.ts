import { swipeIntent } from './swipe-away.ts';

/**
 * Pulling the top of a phone's screen down to fetch it afresh, as apps do.
 * The page itself stays put; a small mark comes down from the top, less
 * far than the finger and slowing as it goes, and let go past the trigger
 * the screen's data is fetched again.
 */

/** The furthest the mark comes down, in pixels. */
export const PULL_MAX = 96;
/** How far the mark has to come before letting go refreshes. */
export const PULL_TRIGGER = 64;
/** How much of the finger's travel the mark follows at first. */
const RESIST = 0.7;

/** Whether a finger that has moved (dx, dy) is pulling down, doing something else, or not decided. */
export function pullIntent(dx: number, dy: number): 'undecided' | 'pull' | 'other' {
  const intent = swipeIntent(dy, dx);
  return intent === 'swipe' ? 'pull' : intent;
}

/** How far the mark comes for a finger `dy` pixels down: slowing towards its most. */
export function pullShown(dy: number): number {
  if (dy <= 0) return 0;
  return PULL_MAX * (1 - Math.exp((-dy * RESIST) / PULL_MAX));
}

/** What letting go with the mark `shown` pixels down does. */
export function pullLetGo(shown: number): 'refresh' | 'back' {
  return shown >= PULL_TRIGGER ? 'refresh' : 'back';
}
