'use client';

import { useEffect, useState } from 'react';
import { useMotionPaused } from './motion-pause.ts';
import { useOnScreen, useReducedMotion } from './use-scroll.ts';

/** How long each phrase stays before the next one rolls in. */
const HOLD_MS = 2600;

/**
 * Phrases that take turns in one place, each rolling up out of the way of
 * the next.
 *
 * Every phrase is laid in the same grid cell, so the cell is as wide as the
 * longest one and nothing around it moves when they change. Decoration:
 * hidden from assistive technology, which reads the heading's own words
 * instead. Still on reduced motion or when the page's motion is paused
 * (`motion-pause.ts`), and paused while off screen.
 */
export function RotatingPhrase({ phrases }: { phrases: readonly string[] }) {
  const [shown, setShown] = useState(0);
  const [ref, onScreen] = useOnScreen<HTMLSpanElement>();
  const reduced = useReducedMotion();
  const paused = useMotionPaused();

  useEffect(() => {
    if (!onScreen || reduced || paused || phrases.length < 2) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setShown((current) => (current + 1) % phrases.length);
    }, HOLD_MS);
    return () => window.clearInterval(timer);
  }, [onScreen, reduced, paused, phrases.length]);

  return (
    <span ref={ref} aria-hidden="true" data-phrases="">
      {phrases.map((phrase, index) => {
        const place =
          index === shown
            ? 'here'
            : index === (shown + phrases.length - 1) % phrases.length
              ? 'gone'
              : 'next';
        return (
          <span key={phrase} data-phrase={place}>
            {phrase}
          </span>
        );
      })}
    </span>
  );
}
