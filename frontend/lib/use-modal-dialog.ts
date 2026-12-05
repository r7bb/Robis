'use client';

import { type SyntheticEvent, useEffect, useRef } from 'react';
import { useLeaving } from './use-leaving.ts';

/**
 * A `<dialog>` shown modally for as long as its component is mounted: it
 * opens with `showModal()` (focus trap, Escape, an inert page behind, a
 * backdrop), gives focus back to whatever opened it, and plays its way out
 * before closing (see `useLeaving`).
 *
 * Spread `dialogProps` on the dialog and call `leave` from its Close
 * button; after a finished action (a post sent) `onClose` itself is fine.
 */
export function useModalDialog(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const latest = useRef(onClose);
  latest.current = onClose;
  const leave = useLeaving(ref, onClose);

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  const dialogProps = {
    ref,
    /** Escape: the way out first, rather than the browser's instant close. */
    onCancel: (event: SyntheticEvent<HTMLDialogElement>) => {
      event.preventDefault();
      leave();
    },
    /** Only a close that left it closed (a form's `method="dialog"`, say). */
    onClose: (event: SyntheticEvent<HTMLDialogElement>) => {
      if (!event.currentTarget.open) latest.current();
    },
  };

  return { ref, leave, dialogProps };
}
