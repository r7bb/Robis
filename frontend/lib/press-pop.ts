import type { AnimationEvent, MouseEvent } from 'react';

/**
 * A small pop when something is turned on by a press: a reaction added, a
 * star given. The element gets `data-pop` for as long as the pop plays
 * (`[data-pop]` in globals.css) and loses it when the ring has gone, so it
 * plays once per press and never on load or on someone else's change.
 * Under reduced motion the CSS plays nothing.
 */

/** Starts the pop on the pressed element, from the beginning if it was mid-pop. */
export function popOnPress(event: MouseEvent<HTMLElement>): void {
  const element = event.currentTarget;
  delete element.dataset.pop;
  // Read a layout value so a pop already playing starts again from the top.
  void element.offsetWidth;
  element.dataset.pop = '';
}

/** Ends the pop once its ring has faded, ready for the next press. */
export function popEnded(event: AnimationEvent<HTMLElement>): void {
  if (event.animationName === 'pop-ring') delete event.currentTarget.dataset.pop;
}
