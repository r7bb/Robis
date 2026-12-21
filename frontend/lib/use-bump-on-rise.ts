'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * True for one bump each time `count` rises, after the first value it is
 * given: never on load and never as it falls. Pair with `data-bump` and
 * `onAnimationEnd={done}`; globals.css plays it only where motion is wanted.
 */
export function useBumpOnRise(count: number | null): { on: boolean; done: () => void } {
  const last = useRef<number | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (count === null) return;
    // A fall ends any bump still waiting for its animation (the badge may
    // have gone, or motion is reduced), so the next rise plays afresh.
    if (last.current !== null) setOn(count > last.current);
    last.current = count;
  }, [count]);
  return { on, done: () => setOn(false) };
}
