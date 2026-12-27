'use client';

import { useEffect, useState } from 'react';

/**
 * How much of the bottom of the screen an on-screen keyboard covers, from
 * the visual viewport, so the formatting bar can sit just above it on a
 * phone. Desktops have no such keyboard, so this stays 0 there.
 */

/** Less than this is a browser's own bar sliding, not a keyboard. */
const KEYBOARD_LEAST_PX = 120;

/** The covered height, in pixels, from the layout and visual viewports; 0 for no keyboard. */
export function keyboardInset(
  layoutHeight: number,
  visualHeight: number,
  visualTop: number,
): number {
  const covered = Math.round(layoutHeight - visualHeight - visualTop);
  return covered >= KEYBOARD_LEAST_PX ? covered : 0;
}

/** The keyboard's height while `watching`, kept up to date as it opens, closes and scrolls. */
export function useKeyboardInset(watching: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const visual = window.visualViewport;
    if (!watching || !visual) {
      setInset(0);
      return;
    }
    const measure = () =>
      setInset(keyboardInset(window.innerHeight, visual.height, visual.offsetTop));
    measure();
    visual.addEventListener('resize', measure);
    visual.addEventListener('scroll', measure);
    return () => {
      visual.removeEventListener('resize', measure);
      visual.removeEventListener('scroll', measure);
    };
  }, [watching]);
  return inset;
}
