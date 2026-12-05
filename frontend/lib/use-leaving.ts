'use client';

import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { beginLeaving } from './leaving.ts';

const REDUCED = '(prefers-reduced-motion: reduce)';

/**
 * A close that plays the way out first (see `beginLeaving`): call the
 * returned function where `onClose` was called (Escape, Close, the
 * backdrop) and `onClose` runs once the element has left. Unmounted
 * meanwhile, it never runs.
 *
 * `showing` names what the element shows, for one kept on the page while
 * what is in it changes (the issue peek): when it changes, a way out under
 * way is called off, so it never closes what has just opened.
 */
export function useLeaving(
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  showing?: string | null,
): () => void {
  const latest = useRef(onClose);
  latest.current = onClose;
  const cancel = useRef<(() => void) | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `showing` is the trigger; the cleanup reads refs only.
  useEffect(() => {
    const element = ref.current;
    return () => {
      cancel.current?.();
      cancel.current = null;
      if (element) delete element.dataset.leaving;
    };
  }, [ref, showing]);

  return useCallback(() => {
    const reduced = window.matchMedia(REDUCED).matches;
    const started = beginLeaving(ref.current, { reduced }, () => latest.current());
    if (started) cancel.current = started;
  }, [ref]);
}
