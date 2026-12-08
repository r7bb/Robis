'use client';

import { useEffect } from 'react';

/** How long a sent message can still be taken back. */
const UNDO_SEND_MS = 5000;

/**
 * Just after a message goes, a moment to take it back, as Gmail and Slack
 * have it: Undo removes it from the room and puts its words back in the box.
 * Gone by itself after a few seconds.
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
  useEffect(() => {
    if (!sent) return;
    const timer = window.setTimeout(onExpire, UNDO_SEND_MS);
    return () => window.clearTimeout(timer);
  }, [sent, onExpire]);
  if (!sent) return null;
  return (
    <p
      role="status"
      className="flex items-center gap-2 border-t border-line bg-raised px-4 pt-2 text-xs text-faint"
    >
      Sent.
      <button
        type="button"
        onClick={onUndo}
        className="rounded px-1 text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        Undo
      </button>
    </p>
  );
}
