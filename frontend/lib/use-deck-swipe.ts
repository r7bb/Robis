'use client';

import { type RefObject, useEffect, useRef } from 'react';
import {
  type CardPose,
  cardPose,
  type DeckGesture,
  type DeckIntent,
  deckIntent,
  gestureFor,
  gestureShown,
} from './deck-swipe.ts';

/** A card springing back after a swipe that was not far enough. */
const SPRING_MS = 220;

/** The card on top of the deck, where a touch began on it; none elsewhere. */
function topCardAt(target: EventTarget | null): HTMLElement | null {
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
function rest(card: HTMLElement, eased: boolean) {
  place(card, { x: 0, y: 0, turn: 0 }, eased);
  delete card.dataset.going;
  if (!eased) card.style.transition = '';
}

/** Whether a finger is moving the card: across, or up. */
const isSwipe = (intent: DeckIntent) => intent === 'sideways' || intent === 'up';

/** How far a finger has gone from where it touched. */
function movedFrom(start: { x: number; y: number }, touch: Touch) {
  return { dx: touch.clientX - start.x, dy: touch.clientY - start.y };
}

/** The card under a finger moved (dx, dy): placed, and marked with what letting go would do. */
function follow(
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
