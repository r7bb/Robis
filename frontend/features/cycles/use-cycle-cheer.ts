'use client';

import { useEffect, useRef, useState } from 'react';
import { type CycleCount, cycleJustFinished } from './cycle-finished.ts';

/** How long the cheer for a finished cycle stays. */
const CHEER_MS = 6000;

/** Whether to cheer now: true for a few seconds after the cycle is finished while in view. */
export function useCycleCheer(now: CycleCount): boolean {
  const before = useRef<CycleCount | null>(null);
  const [cheering, setCheering] = useState(false);
  const { id, done, counted } = now;
  useEffect(() => {
    const next = { id, done, counted };
    if (cycleJustFinished(before.current, next)) setCheering(true);
    before.current = next;
  }, [id, done, counted]);
  useEffect(() => {
    if (!cheering) return;
    const timer = window.setTimeout(() => setCheering(false), CHEER_MS);
    return () => window.clearTimeout(timer);
  }, [cheering]);
  return cheering;
}
