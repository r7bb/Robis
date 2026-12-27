'use client';

/**
 * Whether the landing's motion runs: the one answer every part that moves
 * by itself asks (the opening's drifts, the dot field, the board of cards,
 * the feature scenes and the lines that move a part on).
 *
 * Two things stop it. The system's reduced motion setting, and the visitor
 * pressing Pause motion in the header (`motion-toggle.tsx`), which is kept
 * on this device so the page stays still on the next visit too. Pointer
 * feedback, such as the light under the mouse, a tile leaning away from it
 * or a card picked up and dragged, is not motion of its own and keeps
 * working either way.
 *
 * The choice is read through `useSyncExternalStore` with "not paused" on the
 * server, so the first render matches the server's and the page settles
 * straight after hydration, as `tab-order.ts` does.
 */
import { useSyncExternalStore } from 'react';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';

export const MOTION_KEY = 'robis.landing-motion';
/** The word kept for paused; playing keeps nothing. */
const PAUSED = 'paused';
/** Said on the window when the choice changes in this tab; other tabs hear `storage`. */
const CHANGED = 'robis:landing-motion';

/** Whether a kept value means paused: only the exact word does. */
export function pausedFrom(kept: string | null): boolean {
  return kept === PAUSED;
}

/** Motion runs only when neither the system nor the visitor asked it to stop. */
export function motionRuns({ reduced, paused }: { reduced: boolean; paused: boolean }): boolean {
  return !reduced && !paused;
}

/** Whether the visitor has paused the landing's motion on this device. */
export function motionPausedNow(): boolean {
  try {
    return pausedFrom(localStorage.getItem(MOTION_KEY));
  } catch {
    return false;
  }
}

export function saveMotionPaused(paused: boolean): void {
  try {
    if (paused) localStorage.setItem(MOTION_KEY, PAUSED);
    else localStorage.removeItem(MOTION_KEY);
    fallback = null;
  } catch {
    // Storage refused (private mode, or blocked): the choice holds for
    // this page only, through the event below.
    fallback = paused;
  }
  window.dispatchEvent(new Event(CHANGED));
}

// Where storage is refused, the choice lives here until the page closes.
let fallback: boolean | null = null;

function pausedSnapshot(): boolean {
  return fallback ?? motionPausedNow();
}

function subscribe(changed: () => void): () => void {
  window.addEventListener(CHANGED, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener('storage', changed);
  };
}

/** Whether the visitor has paused the landing's motion. False on the server. */
export function useMotionPaused(): boolean {
  return useSyncExternalStore(subscribe, pausedSnapshot, () => false);
}

/** Whether the landing's own motion runs now: not reduced, not paused. */
export function useLandingMotion(): boolean {
  const reduced = useReducedMotion();
  const paused = useMotionPaused();
  return motionRuns({ reduced, paused });
}
