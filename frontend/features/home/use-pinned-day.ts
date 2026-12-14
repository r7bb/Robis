'use client';

import { type RefObject, useEffect, useState } from 'react';

/**
 * A day of the river held open by a click (or Enter), so its tooltip stays
 * and its workspaces can be followed; let go by Escape, the same day
 * clicked again, or a click anywhere outside the river.
 */
export function usePinnedDay(river: RefObject<HTMLElement | null>) {
  const [pinned, setPinned] = useState<number | null>(null);
  useEffect(() => {
    if (pinned === null) return;
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && river.current?.contains(event.target)) return;
      setPinned(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [pinned, river]);
  return [pinned, setPinned] as const;
}
