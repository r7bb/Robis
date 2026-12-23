/**
 * The top card of the catch-up deck placed under a finger or a pointer:
 * shared by the touch path (use-deck-swipe.ts) and the mouse and pen path
 * (use-deck-drag.ts), so both move the card, mark it and spring it back
 * the same way. The maths is deck-swipe.ts.
 */

import { type CardPose, cardPose, type DeckIntent, gestureShown } from './deck-swipe.ts';

/** A card springing back after a swipe that was not far enough. */
const SPRING_MS = 220;

/** The card on top of the deck, where a touch or press began on it; none elsewhere. */
export function topCardAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>('[data-deck-top]');
}

function place(card: HTMLElement, pose: CardPose, eased: boolean) {
  card.style.transition = eased
    ? `translate ${SPRING_MS}ms var(--ease), rotate ${SPRING_MS}ms var(--ease)`
    : 'none';
  const still = pose.x === 0 && pose.y === 0;
  card.style.translate = still ? '' : `${pose.x}px ${pose.y}px`;
  card.style.rotate = pose.turn ? `${pose.turn}deg` : '';
}

/** The card back at rest, unmarked; eased when it springs back, at once when it has acted. */
export function rest(card: HTMLElement, eased: boolean) {
  place(card, { x: 0, y: 0, turn: 0 }, eased);
  delete card.dataset.going;
  if (!eased) card.style.transition = '';
}

/** Whether a finger or pointer is moving the card: across, or up. */
export const isSwipe = (intent: DeckIntent) => intent === 'sideways' || intent === 'up';

/** The card under a finger or pointer moved (dx, dy): placed, and marked with what letting go would do. */
export function follow(
  card: HTMLElement,
  size: { width: number; height: number },
  intent: DeckIntent,
  dx: number,
  dy: number,
): CardPose {
  const pose = cardPose(intent, dx, dy, size.width);
  place(card, pose, false);
  const going = gestureShown(intent, dx, dy, size);
  if (going) card.dataset.going = going;
  else delete card.dataset.going;
  return pose;
}
