'use client';

import { PauseIcon, PlayIcon } from '@phosphor-icons/react';
import { saveMotionPaused, useMotionPaused } from './landing-motion.ts';

/**
 * Pause motion, in the landing's header: one press holds everything on the
 * page that moves by itself (the opening's drifts and falling light, the
 * rolling phrase, the tile board, the feature scenes and the lines that
 * move a part on), and another lets it go again. Kept on this device.
 *
 * A toggle with one name, pressed while paused, so a screen reader hears
 * "Pause motion, pressed". The icon shows what a press would do next.
 * Gone under reduced motion, where nothing moves by itself to pause.
 */
export function MotionToggle({ dark = false }: { dark?: boolean }) {
  const paused = useMotionPaused();
  const Icon = paused ? PlayIcon : PauseIcon;
  const tone = dark
    ? `text-[rgb(250_250_248/0.86)] hover:bg-[rgb(250_250_248/0.12)] hover:text-[rgb(250_250_248)] ${paused ? 'bg-[rgb(250_250_248/0.12)]' : ''}`
    : `text-muted hover:bg-content/[0.07] hover:text-content ${paused ? 'bg-content/[0.07] text-content' : ''}`;

  return (
    <button
      type="button"
      aria-pressed={paused}
      onClick={() => saveMotionPaused(!paused)}
      className={`grid size-9 shrink-0 place-items-center rounded-full transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-reduce:hidden ${tone}`}
    >
      <Icon aria-hidden="true" weight="fill" className="size-4" />
      <span className="sr-only">Pause motion</span>
    </button>
  );
}
