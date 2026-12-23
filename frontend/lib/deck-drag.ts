/**
 * A catch-up card dragged with a mouse or a pen (use-deck-drag.ts): the
 * same rule as a finger (deck-swipe.ts) decides which way it goes and what
 * letting go does. This is only what is different about a pointer: which
 * presses start a drag, and when letting go is still a click. No React, so
 * it is tested alone.
 */

import type { DeckIntent } from './deck-swipe.ts';

/** The main button of a mouse, and a pen touching down. */
const MAIN_BUTTON = 0;

/** What a pointer press says about itself, as a PointerEvent carries it. */
type Press = { pointerType: string; button: number; isPrimary: boolean };

/** Where on the card a press landed. */
type PressPlace = {
  /** On a button, link or field inside the card, which keeps its own press. */
  onControl: boolean;
  /** On words already selected, which a press may be about to drag or copy. */
  inSelection: boolean;
};

/**
 * Inside the card, what a press is for itself and never starts a drag.
 * The card is itself a link, so it is left out where this is used.
 */
export const DRAG_CONTROLS =
  'a, button, input, textarea, select, label, summary, [contenteditable=""], [contenteditable="true"], [role="button"]';

/**
 * Whether a press starts dragging the card: a mouse's main button or a pen,
 * never a finger (the touch path has its own), on the card itself rather
 * than a control in it or words already selected.
 */
export function dragStarts(press: Press, place: PressPlace): boolean {
  if (press.pointerType === 'touch') return false;
  if (press.button !== MAIN_BUTTON || !press.isPrimary) return false;
  return !place.onControl && !place.inSelection;
}

/**
 * Whether letting go is a click on the card: only when the pointer never
 * went past the few pixels a direction takes to decide (deck-swipe.ts
 * `deckIntent`). Any drag, even one that does nothing, is not.
 */
export function dragIsClick(intent: DeckIntent): boolean {
  return intent === 'undecided';
}
