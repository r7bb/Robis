'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { follow, isSwipe, rest, topCardAt } from './deck-card-place.ts';
import {
  type CardPose,
  type DeckGesture,
  type DeckIntent,
  deckIntent,
  gestureFor,
} from './deck-swipe.ts';

/** How far a finger has gone from where it touched. */
function movedFrom(start: { x: number; y: number }, touch: Touch) {
  return { dx: touch.clientX - start.x, dy: touch.clientY - start.y };
}

/**
 * The top card of the catch-up deck under a finger (deck-swipe.ts): it
 * follows, tilting, and says (`data-going`) what letting go would do; let
 * go far enough or flicked, `onGesture` gets what to do and where the card
 * was, for it to fly on from there. A tap stays a tap and opens it. Listens
 * on `stage`, which holds the cards, while `showing` names a card on top.
 */
export function useDeckSwipe(
  stage: RefObject<HTMLElement | null>,
  onGesture: (gesture: DeckGesture, from: CardPose) => void,
  showing: string | null,
) {
  const latest = useRef(onGesture);
  latest.current = onGesture;

  useEffect(() => {
    const found = stage.current;
    if (!found || !showing) return;
    const area: HTMLElement = found;
    let start: {
      x: number;
      y: number;
      at: number;
      finger: number;
      card: HTMLElement;
      size: { width: number; height: number };
    } | null = null;
    let intent: DeckIntent = 'undecided';
    let pose: CardPose = { x: 0, y: 0, turn: 0 };

    const fingerOf = (event: TouchEvent) =>
      [...event.changedTouches].find((touch) => touch.identifier === start?.finger) ?? null;

    /** A swipe given up part way (a second finger): the card goes back. */
    function abandon() {
      if (start && intent !== 'undecided') rest(start.card, true);
      start = null;
      intent = 'undecided';
    }

    function onStart(event: TouchEvent) {
      const touch = event.touches[0];
      const card = event.touches.length === 1 && touch ? topCardAt(event.target) : null;
      if (!touch || !card) return abandon();
      const { width, height } = card.getBoundingClientRect();
      start = {
        x: touch.clientX,
        y: touch.clientY,
        at: performance.now(),
        finger: touch.identifier,
        card,
        size: { width, height },
      };
      intent = 'undecided';
      pose = { x: 0, y: 0, turn: 0 };
    }

    function onMove(event: TouchEvent) {
      const touch = start && fingerOf(event);
      if (!start || !touch) return;
      const { dx, dy } = movedFrom(start, touch);
      if (intent === 'undecided') intent = deckIntent(dx, dy);
      if (!isSwipe(intent)) return;
      // The card follows the finger, and nothing under it scrolls.
      if (event.cancelable) event.preventDefault();
      pose = follow(start.card, start.size, intent, dx, dy);
    }

    function onEnd(event: TouchEvent) {
      const touch = start && fingerOf(event);
      if (!start || !touch) return;
      const { card, size, at } = start;
      const { dx, dy } = movedFrom(start, touch);
      const swiped = isSwipe(intent);
      const gesture = gestureFor(intent, dx, dy, performance.now() - at, size);
      start = null;
      intent = 'undecided';
      if (!swiped) return;
      // A swipe is not a tap: the card's link is not followed as well.
      if (event.cancelable) event.preventDefault();
      if (!gesture) return rest(card, true);
      rest(card, false);
      latest.current(gesture, pose);
    }

    area.addEventListener('touchstart', onStart, { passive: true });
    // Not passive: a card being swiped keeps the screen still.
    area.addEventListener('touchmove', onMove, { passive: false });
    area.addEventListener('touchend', onEnd);
    area.addEventListener('touchcancel', abandon);
    return () => {
      area.removeEventListener('touchstart', onStart);
      area.removeEventListener('touchmove', onMove);
      area.removeEventListener('touchend', onEnd);
      area.removeEventListener('touchcancel', abandon);
      if (start) rest(start.card, false);
    };
  }, [stage, showing]);
}
