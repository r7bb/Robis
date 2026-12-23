'use client';

import { type RefObject, useCallback, useEffect, useState } from 'react';
import { edgesOf, type ScrollEdges } from './scroll-edges.ts';

/**
 * Whether a sideways strip has more to either side, to fade that edge.
 * Measured on every resize and whenever `contentKey` changes, as content
 * that loads after the strip is drawn widens what it holds without
 * resizing it; call `measure` from the strip's scroll handler.
 */
export function useScrollEdges(strip: RefObject<HTMLElement | null>, contentKey: string) {
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false });
  const measure = useCallback(() => {
    const box = strip.current;
    if (!box) return;
    const next = edgesOf(box);
    setEdges((was) => (was.left === next.left && was.right === next.right ? was : next));
  }, [strip]);
  useEffect(() => {
    const box = strip.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [strip, measure]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: contentKey is what changes the strip's contents
  useEffect(measure, [contentKey, measure]);
  return { ...edges, measure };
}
