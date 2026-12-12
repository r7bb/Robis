'use client';

import { type RefObject, useEffect } from 'react';

/** Where a sideways strip was left, for this browser session: a board's columns on a phone. */
type Shelf = Pick<Storage, 'getItem' | 'setItem'>;

const PREFIX = 'robis:scroll:';
/** How long scrolling rests before where it stopped is written down. */
const KEEP_AFTER_MS = 150;

/** The place kept for `key`, or 0 for none, a bad value, or no storage. */
export function keptScroll(shelf: Shelf | null, key: string): number {
  try {
    const value = Number(shelf?.getItem(PREFIX + key));
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  } catch {
    return 0;
  }
}

/** Keep the place for `key`; storage refused (private browsing) costs only the convenience. */
export function keepScroll(shelf: Shelf | null, key: string, left: number): void {
  try {
    shelf?.setItem(PREFIX + key, String(Math.max(0, Math.round(left))));
  } catch {
    // Nowhere to keep it: the strip opens at its start next time, as before.
  }
}

function sessionShelf(): Shelf | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * A strip that scrolls sideways comes back where it was left: on a phone,
 * the column you were on when you opened a card is still there when you
 * return. Kept per `key` for this browser session only. `ready` waits for
 * the strip to have its contents, so there is room to scroll back into.
 */
export function useRememberedScroll(
  strip: RefObject<HTMLElement | null>,
  key: string,
  ready: boolean,
) {
  useEffect(() => {
    const element = strip.current;
    if (!element || !ready) return;
    const shelf = sessionShelf();
    const left = keptScroll(shelf, key);
    if (left > 0) element.scrollLeft = left;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => keepScroll(shelf, key, element.scrollLeft), KEEP_AFTER_MS);
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      element.removeEventListener('scroll', onScroll);
    };
  }, [strip, key, ready]);
}
