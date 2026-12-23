'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { follow, isSwipe, rest, topCardAt } from './deck-card-place.ts';
import { DRAG_CONTROLS, dragIsClick, dragStarts } from './deck-drag.ts';
import {
  type CardPose,
  type DeckGesture,
  type DeckIntent,
  deckIntent,
  gestureFor,
} from './deck-swipe.ts';

/** Where a press on the card began, and what it held while it lasts. */
type Press = {
  x: number;
  y: number;
  at: number;
  pointer: number;
  card: HTMLElement;
  size: { width: number; height: number };
  /** Puts the page's text selection back as it was. */
  release: () => void;
};

/** Whether a press landed on a control inside the card (the card is a link itself). */
function onControlIn(card: HTMLElement, target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const control = target.closest(DRAG_CONTROLS);
  return control !== null && control !== card && card.contains(control);
}

/** Whether a press landed on words already selected. */
function inSelection(target: EventTarget | null): boolean {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !(target instanceof Node)) return false;
  return selection.containsNode(target, true);
}

/** No text on the page is selected while a card is held; after, it is as it was. */
function holdSelection(): () => void {
  const root = document.documentElement.style;
  const was = root.getPropertyValue('user-select');
  const wasWebkit = root.getPropertyValue('-webkit-user-select');
  root.setProperty('user-select', 'none');
  root.setProperty('-webkit-user-select', 'none');
  return () => {
    root.setProperty('user-select', was);
    root.setProperty('-webkit-user-select', wasWebkit);
  };
}

/**
 * The top card of the catch-up deck dragged with a mouse or a pen, as
 * useDeckSwipe moves it under a finger: the same rule (deck-swipe.ts)
 * decides which way it goes and what letting go does, and the card moves,
 * tilts and springs back the same way. A press that never moves past a
 * few pixels stays a click; a drag is not one, so the card is not opened
 * as well. Fingers are left to useDeckSwipe: a touch that starts while a
 * pen press is held (a stylus that sends both) drops the press.
 */
export function useDeckDrag(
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
    let press: Press | null = null;
    let intent: DeckIntent = 'undecided';
    let pose: CardPose = { x: 0, y: 0, turn: 0 };
    // Set as a drag is let go, for the click the browser sends after it.
    let swallowClick = false;

    /** The press over: the pointer, the page's selection and the cursor let go. */
    function letGo(held: Press) {
      press = null;
      intent = 'undecided';
      held.release();
      delete held.card.dataset.dragging;
      if (held.card.hasPointerCapture(held.pointer)) held.card.releasePointerCapture(held.pointer);
    }

    /** A drag given up part way (cancelled, or a finger came down): the card goes back. */
    function abandon() {
      if (!press) return;
      const held = press;
      const moved = intent !== 'undecided';
      letGo(held);
      if (moved) rest(held.card, true);
    }

    function onDown(event: PointerEvent) {
      swallowClick = false;
      if (press) return;
      const card = topCardAt(event.target);
      if (!card) return;
      const place = {
        onControl: onControlIn(card, event.target),
        inSelection: inSelection(event.target),
      };
      if (!dragStarts(event, place)) return;
      const { width, height } = card.getBoundingClientRect();
      card.setPointerCapture(event.pointerId);
      card.dataset.dragging = '';
      press = {
        x: event.clientX,
        y: event.clientY,
        at: performance.now(),
        pointer: event.pointerId,
        card,
        size: { width, height },
        release: holdSelection(),
      };
      intent = 'undecided';
      pose = { x: 0, y: 0, turn: 0 };
    }

    function onMove(event: PointerEvent) {
      if (!press || event.pointerId !== press.pointer) return;
      const dx = event.clientX - press.x;
      const dy = event.clientY - press.y;
      if (intent === 'undecided') intent = deckIntent(dx, dy);
      if (!isSwipe(intent)) return;
      pose = follow(press.card, press.size, intent, dx, dy);
    }

    function onUp(event: PointerEvent) {
      if (!press || event.pointerId !== press.pointer) return;
      const held = press;
      const dx = event.clientX - held.x;
      const dy = event.clientY - held.y;
      const swiped = isSwipe(intent);
      const gesture = gestureFor(intent, dx, dy, performance.now() - held.at, held.size);
      swallowClick = !dragIsClick(intent);
      letGo(held);
      if (!swiped) return;
      if (!gesture) return rest(held.card, true);
      rest(held.card, false);
      latest.current(gesture, pose);
    }

    /** A drag is not a click: the card's link is not followed as well. A key's click (detail 0) always is. */
    function onClick(event: MouseEvent) {
      if (!swallowClick || event.detail === 0) return;
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    }

    /** Nothing in a held card (a picture, a word) is dragged away by the browser instead. */
    function onDragStart(event: DragEvent) {
      if (press) event.preventDefault();
    }

    area.addEventListener('pointerdown', onDown);
    area.addEventListener('pointermove', onMove);
    area.addEventListener('pointerup', onUp);
    area.addEventListener('pointercancel', abandon);
    area.addEventListener('lostpointercapture', abandon);
    area.addEventListener('touchstart', abandon, { passive: true });
    area.addEventListener('dragstart', onDragStart);
    // Before the card's own click handler and its link, so a drag never opens it.
    area.addEventListener('click', onClick, { capture: true });
    return () => {
      area.removeEventListener('pointerdown', onDown);
      area.removeEventListener('pointermove', onMove);
      area.removeEventListener('pointerup', onUp);
      area.removeEventListener('pointercancel', abandon);
      area.removeEventListener('lostpointercapture', abandon);
      area.removeEventListener('touchstart', abandon);
      area.removeEventListener('dragstart', onDragStart);
      area.removeEventListener('click', onClick, { capture: true });
      if (!press) return;
      const held = press;
      letGo(held);
      rest(held.card, false);
    };
  }, [stage, showing]);
}
