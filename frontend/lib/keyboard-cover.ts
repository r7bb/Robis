'use client';

import { type RefObject, useEffect, useState } from 'react';

/**
 * How far up from its bottom a box is hidden by the on-screen keyboard: the
 * part below the visible view, which starts `viewportTop` down the page
 * (the browser pans the page to show the box being typed in) and is
 * `viewportHeight` tall. Whole pixels, and never less than none.
 */
export function keyboardCover(boxBottom: number, viewportTop: number, viewportHeight: number) {
  return Math.max(0, Math.round(boxBottom - (viewportTop + viewportHeight)));
}

/**
 * The keyboard's cover over this box, kept current while it opens, closes
 * and the page pans; nothing where the browser cannot say. Pad the box's
 * bottom by it and what sits there (a message box) stays above the keys.
 * Padding leaves the box's own edges where they were, so it never feeds
 * back into the next reading.
 */
export function useKeyboardCover(box: RefObject<HTMLElement | null>): number {
  const [cover, setCover] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      const bottom = box.current?.getBoundingClientRect().bottom;
      setCover(bottom === undefined ? 0 : keyboardCover(bottom, view.offsetTop, view.height));
    };
    measure();
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    };
  }, [box]);
  return cover;
}
