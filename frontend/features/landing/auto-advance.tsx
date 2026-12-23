'use client';

import { type CSSProperties, type RefObject, useEffect, useState } from 'react';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { useLandingMotion } from './landing-motion.ts';
import { useOnScreen } from './use-scroll.ts';
import './auto-advance.css';

/**
 * A part of the landing that moves on by itself: a line fills, and when it
 * is full the part shows its next step. Shared by the screens under the
 * lime wall and the features below them.
 *
 * The line is a CSS animation, so its pauses cost nothing to run: it only
 * runs while the part is on screen in a tab that is showing (`data-auto` on
 * the host), and holds while the pointer is over it or keyboard focus is
 * inside it. Under reduced motion, or once the visitor presses Pause motion
 * in the header, there is no line and nothing moves on its own: the visitor
 * picks each step.
 */
export function useAutoAdvance<T extends HTMLElement>(dwellMs: number) {
  const [hostRef, onScreen] = useOnScreen<T>();
  const reduced = useReducedMotion();
  const showing = useTabShowing();
  const running = useLandingMotion();
  return {
    hostRef: hostRef as RefObject<T | null>,
    /** Whether the line is drawn at all: false under reduced motion or paused. */
    running,
    reduced,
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
