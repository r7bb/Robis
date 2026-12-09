/**
 * A chat message swiped left with a finger answers it, as Telegram has it:
 * right is taken, as it swipes the chat away on a phone. The row follows
 * the finger, slowing past the point that counts so it is felt, and let go
 * there, it replies; short of it, it springs back. No React, so it is
 * tested alone; which way a finger is going is swipe-away.ts's `swipeIntent`.
 */

/** How far left a message has to be pulled to reply. */
export const REPLY_PX = 56;
/** The furthest a row moves, however far the finger goes. */
export const PULL_MAX_PX = 96;
/** Past the reply point the row moves this much for each pixel the finger does. */
const PAST_RATE = 0.35;

/** Whether a swipe let go `along` pixels to the left replies. */
export function swipeReplies(along: number): boolean {
  return along >= REPLY_PX;
}

/** How far the row sits for a finger `along` pixels to the left. */
export function pullFor(along: number): number {
  if (along <= 0) return 0;
  if (along <= REPLY_PX) return along;
  return Math.min(PULL_MAX_PX, REPLY_PX + (along - REPLY_PX) * PAST_RATE);
}
