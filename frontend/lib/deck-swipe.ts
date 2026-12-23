/**
 * A catch-up card under a finger (features/inbox/catch-up-deck.tsx): right
 * marks it done, left snoozes it, up opens it. The card follows the finger
 * and tilts a little as it goes; let go far enough, or flicked, it acts and
 * flies off the way it went, otherwise it springs back. The distances and
 * the flick are the ones a sheet swiped away uses (swipe-away.ts), so the
 * whole app asks the same of a finger. No React, so it is tested alone.
 */

import { AWAY_SHARE, DECIDE_PX, swipeCloses } from './swipe-away.ts';

/** What a card let go does. */
export type DeckGesture = 'done' | 'snooze' | 'open';

/** What a finger on a card is doing: not decided yet, across, up, or something the deck leaves be. */
export type DeckIntent = 'undecided' | 'sideways' | 'up' | 'other';

/** The most a card tilts as it is pulled across, in degrees. */
export const MAX_TURN_DEG = 12;
/** How much it tilts for a pull the card's whole width: a little, then no more. */
const TURN_PER_WIDTH_DEG = 16;
/** How much of the finger's up and down a card pulled across follows. */
const ACROSS_FOLLOW = 0.2;
/** Up has to be this much more up than across, so a diagonal is not an open. */
const UP_LEAD = 1.5;
/** How far past the screen a flung card goes, as a share of the card. */
const FLING_SHARE = 1.5;

type Size = { width: number; height: number };

/** Where a card sits: moved across and up (pixels), and tilted (degrees). */
export type CardPose = { x: number; y: number; turn: number };

const REST: CardPose = { x: 0, y: 0, turn: 0 };

/** What a finger that has moved (dx, dy) from where it touched is doing. */
export function deckIntent(dx: number, dy: number): DeckIntent {
  if (Math.hypot(dx, dy) < DECIDE_PX) return 'undecided';
  if (Math.abs(dx) >= Math.abs(dy)) return 'sideways';
  return dy < 0 && -dy > Math.abs(dx) * UP_LEAD ? 'up' : 'other';
}

/**
 * What a card let go after `ms`, moved (dx, dy), does: far enough (a third
 * of the card) or quick enough, it acts; otherwise nothing, and it springs back.
 */
export function gestureFor(
  intent: DeckIntent,
  dx: number,
  dy: number,
  ms: number,
  size: Size,
): DeckGesture | null {
  if (intent === 'sideways') {
    if (!swipeCloses(Math.abs(dx), ms, size.width)) return null;
    return dx > 0 ? 'done' : 'snooze';
  }
  if (intent === 'up') return swipeCloses(-dy, ms, size.height) ? 'open' : null;
  return null;
}

/**
 * What the card says it will do while it is pulled: by distance alone, so
 * it never promises something a slow let go would not do.
 */
export function gestureShown(
  intent: DeckIntent,
  dx: number,
  dy: number,
  size: Size,
): DeckGesture | null {
  if (intent === 'sideways' && Math.abs(dx) >= size.width * AWAY_SHARE) {
    return dx > 0 ? 'done' : 'snooze';
  }
  if (intent === 'up' && -dy >= size.height * AWAY_SHARE) return 'open';
  return null;
}

/** Where a card `width` wide sits under a finger moved (dx, dy). */
export function cardPose(intent: DeckIntent, dx: number, dy: number, width: number): CardPose {
  if (intent === 'sideways') {
    const turn = (dx / Math.max(width, 1)) * TURN_PER_WIDTH_DEG;
    return {
      x: dx,
      y: dy * ACROSS_FOLLOW,
      turn: Math.max(-MAX_TURN_DEG, Math.min(MAX_TURN_DEG, turn)),
    };
  }
  if (intent === 'up') return { x: 0, y: Math.min(0, dy), turn: 0 };
  return REST;
}

/** Where a card goes once it has acted: off the screen the way it went. */
export function flingPose(gesture: DeckGesture, size: Size): CardPose {
  if (gesture === 'open') return { x: 0, y: -size.height * FLING_SHARE, turn: 0 };
  const way = gesture === 'done' ? 1 : -1;
  return { x: way * size.width * FLING_SHARE, y: 0, turn: way * MAX_TURN_DEG };
}
