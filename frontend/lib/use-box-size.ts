'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';

export type BoxSize = { width: number; height: number };

/**
 * The drawn size of an element, kept up to date as the window, a panel or
 * the layout around it changes, so a drawing can be made at its real size
 * instead of stretched. Null until it has been measured once.
 */
export function useBoxSize<T extends Element>(): [RefObject<T | null>, BoxSize | null] {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<BoxSize | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      const next = { width: Math.round(width), height: Math.round(height) };
      // A new object only when it changed, so nothing redraws for nothing.
      setSize((was) => (was?.width === next.width && was.height === next.height ? was : next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}
