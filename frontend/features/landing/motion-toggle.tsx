'use client';

import { saveMotionPaused, useMotionPaused } from './landing-motion.ts';

/**
 * Pause motion, a quiet line of text in the home page's footer: one press
 * holds everything on the page that moves by itself (the opening's drifts
 * and falling light, the tile board, the feature scenes and the lines that
 * move a part on), and another lets it go again. Kept on this device. It
 * lives in the footer so the header stays clean.
 *
 * A toggle with one name, pressed while paused, so a screen reader hears
 * "Pause motion, pressed". Gone under reduced motion, where nothing moves
 * by itself to pause.
 */
export function MotionToggle() {
  const paused = useMotionPaused();
  return (
    <button
      type="button"
      aria-pressed={paused}
      onClick={() => saveMotionPaused(!paused)}
      className={`inline-block rounded py-3 text-sm transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-reduce:hidden ${paused ? 'text-content' : 'text-faint'}`}
    >
      Pause motion
    </button>
  );
}
