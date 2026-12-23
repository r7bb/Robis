'use client';

import { useSyncExternalStore } from 'react';

/**
 * One pause for everything on the landing page that moves by itself: the
 * tile board, the rolling phrase, the dot field, the floating tiles, and
 * the screens and features that move on. Any pause button on the page
 * stops them all, and any play button starts them all again, so a reader
 * who asks for stillness gets it everywhere (WCAG 2.2.2). Kept for the
 * visit, not stored: a new visit starts moving again.
 */
let paused = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Pause everything, or set it all moving again. */
export function toggleMotion() {
  paused = !paused;
  for (const listener of listeners) listener();
}

/** Whether the reader has paused the page's motion. Always false on the server. */
export function useMotionPaused(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => paused,
    () => false,
  );
}

/** For code outside React (the field's draw loop): the same answer, read now. */
export function motionPaused(): boolean {
  return paused;
}
