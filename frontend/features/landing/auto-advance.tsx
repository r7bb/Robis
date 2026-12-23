'use client';

import { PauseIcon, PlayIcon } from '@phosphor-icons/react';
import { type CSSProperties, type RefObject, useEffect, useState } from 'react';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { toggleMotion, useMotionPaused } from './motion-pause.ts';
import { useOnScreen } from './use-scroll.ts';
import './auto-advance.css';

/**
 * A part of the landing that moves on by itself: a line fills, and when it
 * is full the part shows its next step. Shared by the screens under the
 * lime wall and the features below them.
 *
 * The line is a CSS animation, so its pauses cost nothing to run: it only
 * runs while the part is on screen in a tab that is showing (`data-auto` on
 * the host), holds while
 * the pointer is over it or keyboard focus is inside it, stops from the
 * button (which pauses all the page's motion, `motion-pause.ts`), and under
 * reduced motion
 * there is no line and nothing moves on its own.
 */
export function useAutoAdvance<T extends HTMLElement>(dwellMs: number) {
  const stopped = useMotionPaused();
  const [hostRef, onScreen] = useOnScreen<T>();
  const reduced = useReducedMotion();
  const showing = useTabShowing();
  const running = !reduced && !stopped;
  return {
    hostRef: hostRef as RefObject<T | null>,
    /** Whether the line is drawn at all: false when stopped or under reduced motion. */
    running,
    reduced,
    stopped,
    toggle: toggleMotion,
    /** Spread on the host: where the line may run, and how long it takes. */
    hostProps: {
      'data-auto': running && onScreen && showing ? '' : undefined,
      style: { '--dwell': `${dwellMs}ms` } as CSSProperties,
    },
  };
}

/** Whether the browser tab is the one showing: nothing moves on in a tab left behind. */
function useTabShowing(): boolean {
  const [showing, setShowing] = useState(true);
  useEffect(() => {
    const update = () => setShowing(document.visibilityState === 'visible');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return showing;
}

/** The filling line. `step` restarts it; `onDone` fires when it is full. */
export function ProgressLine({
  step,
  onDone,
  className = '',
}: {
  step: number;
  onDone: () => void;
  className?: string;
}) {
  return (
    <span aria-hidden="true" data-progress-line="" className={className}>
      <span key={step} onAnimationEnd={onDone} />
    </span>
  );
}

/** Stop or start the moving on. Not drawn under reduced motion, where nothing moves. */
export function AutoToggle({
  stopped,
  onToggle,
  label,
  className = '',
}: {
  stopped: boolean;
  onToggle: () => void;
  /** What moves, for the button's name: "the screens". */
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={stopped ? `Play ${label}` : `Pause ${label}`}
      data-auto-toggle=""
      className={`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content ${className}`}
    >
      {stopped ? <PlayIcon weight="fill" /> : <PauseIcon weight="fill" />}
    </button>
  );
}
