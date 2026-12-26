'use client';

import { useEffect, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** How long a sent message can still be taken back. */
const UNDO_SEND_MS = 5000;

/**
 * Just after a message goes, a moment to take it back, as Gmail and Slack
 * have it: Undo removes it from the room and puts its words back in the box.
 * Gone by itself after a few seconds, but not while a pointer or focus is on
 * it, so reaching for Undo never races the clock (as the board's move note).
 */
export function UndoSend({
  sent,
  onUndo,
  onExpire,
}: {
  sent: { id: string } | null;
  onUndo: () => void;
  onExpire: () => void;
}) {
  const [held, setHeld] = useState(false);
  const { t } = useT();
  // A note replaced or gone under the pointer never hears it leave: each new one starts unheld.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sent` changing is the signal
  useEffect(() => setHeld(false), [sent]);

  useEffect(() => {
    if (!sent || held) return;
    const timer = window.setTimeout(onExpire, UNDO_SEND_MS);
    return () => window.clearTimeout(timer);
  }, [sent, held, onExpire]);

  // The status region stays mounted and only its words come and go: one that
  // appears together with its content is often not announced at all. Empty,
  // it takes no room.
  return (
    <p
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={
        sent
          ? 'flex items-center gap-2 border-t border-line bg-raised px-4 pt-2 text-xs text-faint'
          : undefined
      }
    >
      {sent ? (
        <>
          {t('chat.sent')}
          <button
            type="button"
            onClick={onUndo}
            className="min-h-9 rounded px-3 text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('chat.undo')}
          </button>
        </>
      ) : null}
    </p>
  );
}
