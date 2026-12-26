'use client';

import { useEffect, useState } from 'react';
import { priorityLabel, statusLabel } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { changeSaying, isUndoKey, type LastChange, UNDO_SHOWN_MS } from './move-undo.ts';

/**
 * After a card moves to another column, a note at the bottom of the board
 * says where it went and offers to take it back: Undo, or Command-Z
 * (Control-Z) when no field or dialog has the key. It goes after a few seconds, but not while
 * a pointer or focus is on it, so reaching for Undo never races the clock.
 * Said politely to a screen reader, without taking focus from the board.
 */
export function MoveUndo({
  move,
  onUndo,
  onDismiss,
}: {
  move: LastChange | null;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  const [held, setHeld] = useState(false);
  const { t, locale } = useT();
  // A note replaced or gone under the pointer never hears it leave: each new one starts unheld.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `move` changing is the signal
  useEffect(() => setHeld(false), [move]);

  useEffect(() => {
    if (!move || held) return;
    const timer = window.setTimeout(onDismiss, UNDO_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [move, held, onDismiss]);

  useEffect(() => {
    if (!move) return;
    function onKey(event: KeyboardEvent) {
      // A field, a dialog or the page may have a use for it; a held key undoes once.
      if (event.repeat || !isUndoKey(event, busyElsewhere(event))) return;
      event.preventDefault();
      onUndo();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [move, onUndo]);

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      {move ? (
        <section
          key={`${move.id}:${move.to}`}
          aria-label={t('kind' in move ? 'card.priorityChanged' : 'card.movedLabel')}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className="move-undo pointer-events-auto flex items-center gap-3 rounded-full border border-line bg-raised py-1.5 pl-4 pr-1.5 text-sm text-content shadow-pop"
        >
          <span>
            {changeSaying(
              move,
              {
                status: (status) => statusLabel(status, locale),
                priority: (priority) => priorityLabel(priority, locale),
              },
              locale,
            )}
          </span>
          <button
            type="button"
            onClick={onUndo}
            className="min-h-9 rounded-full px-3 text-sm font-medium text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('card.undo')}
          </button>
        </section>
      ) : null}
    </div>
  );
}
