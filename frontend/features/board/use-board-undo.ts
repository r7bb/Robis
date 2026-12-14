'use client';

import type { IssuePriority } from '@robis/shared';
import { useCallback, useEffect, useState } from 'react';
import { type LastChange, type LastMove, type LastPriority, priorityChange } from './move-undo.ts';

type Card = { id: string; key: string; priority: IssuePriority };

/**
 * One offer to undo for the board, whatever changed last: a card moved to
 * another column (kept by the drag, board-drag.ts) or given another
 * priority (kept here). A new change of either kind replaces the offer.
 */
export function useBoardUndo(
  drag: { lastMove: LastMove | null; undoMove: () => Promise<void>; dismissMove: () => void },
  cards: readonly Card[],
  update: (id: string, patch: { priority: IssuePriority }) => Promise<unknown>,
) {
  const [lastPriority, setLastPriority] = useState<LastPriority | null>(null);
  // A move after a priority change is now the last change.
  useEffect(() => {
    if (drag.lastMove) setLastPriority(null);
  }, [drag.lastMove]);

  const setPriority = (id: string, priority: IssuePriority) => {
    const card = cards.find((c) => c.id === id);
    const change = card ? priorityChange(card, priority) : null;
    if (!change) return;
    drag.dismissMove();
    setLastPriority(change);
    void update(id, { priority }).catch(() =>
      setLastPriority((now) => (now === change ? null : now)),
    );
  };

  const undo = () => {
    if (!lastPriority) {
      void drag.undoMove();
      return;
    }
    const change = lastPriority;
    setLastPriority(null);
    // Someone may have changed it since; then there is nothing of ours to put back.
    if (cards.find((c) => c.id === change.id)?.priority !== change.to) return;
    void update(change.id, { priority: change.back });
  };

  // Kept the same between renders: the note's timer restarts whenever it changes.
  const { dismissMove } = drag;
  const dismiss = useCallback(() => {
    setLastPriority(null);
    dismissMove();
  }, [dismissMove]);

  const shown: LastChange | null = lastPriority ?? drag.lastMove;
  return { shown, setPriority, undo, dismiss };
}
