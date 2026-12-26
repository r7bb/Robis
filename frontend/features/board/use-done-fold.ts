'use client';

import { useCallback, useEffect, useState } from 'react';
import { type FoldCard, foldDone } from './done-fold.ts';

/**
 * The Done column folded (done-fold.ts), and whether this board's older
 * done issues were asked for: kept for the session in this tab, so going
 * to an issue and back keeps them out, and a new session starts folded.
 */

const storageKey = (projectId: string) => `robis:done-open:${projectId}`;

/** What the board draws, how many older done issues wait, and whether they were asked for. */
export type DoneFoldState<T> = {
  visible: readonly T[];
  older: number;
  open: boolean;
  toggle: () => void;
};

/** `off` where nothing folds (the timeline): every card is drawn and none wait. */
export function useDoneFold<T extends FoldCard>(
  projectId: string,
  cards: readonly T[],
  off = false,
): DoneFoldState<T> {
  // The clock is read once the page is on the device, so the first paint matches the server's.
  const [now, setNow] = useState<Date | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setNow(new Date());
    try {
      setOpen(sessionStorage.getItem(storageKey(projectId)) === '1');
    } catch {
      setOpen(false);
    }
  }, [projectId]);

  const toggle = useCallback(
    () =>
      setOpen((was) => {
        try {
          if (was) sessionStorage.removeItem(storageKey(projectId));
          else sessionStorage.setItem(storageKey(projectId), '1');
        } catch {
          // Blocked storage: shown for now, folded again next time.
        }
        return !was;
      }),
    [projectId],
  );

  const { shown, folded } = off ? { shown: cards, folded: [] } : foldDone(cards, { now });
  return { visible: open ? cards : shown, older: folded.length, open, toggle };
}
