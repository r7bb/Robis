'use client';

import { type ReactNode, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';

/** A modal over the conversation, in the chat's dialog look: a title, its words, a way out. */
export function DirectDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Given `leave`, to close it the way Escape does. */
  children: (leave: () => void) => ReactNode;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[10vh] max-h-[80vh] w-[min(30rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="border-b border-line px-5 py-3">
        <h2 id={titleId} className="text-sm font-semibold">
          {title}
        </h2>
      </div>
      <div className="px-5 py-4">{children(leave)}</div>
    </dialog>
  );
}

/**
 * A header action asked once more before it runs, in a dialog, so it works
 * the same pressed in the row or from its More menu.
 */
export function ConfirmButton({
  label,
  title,
  body,
  confirmLabel,
  onConfirm,
  className,
}: {
  label: string;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  /** Settles once done; a failure is said in the dialog. */
  onConfirm: () => Promise<unknown>;
  className: string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open ? (
        <DirectDialog title={title} onClose={() => setOpen(false)}>
          {(leave) => (
            <>
              <div className="text-sm leading-relaxed text-muted">{body}</div>
              {failed ? (
                <p role="alert" className="mt-3 text-sm text-danger-soft">
                  {failed}
                </p>
              ) : null}
              <div className="mt-4 flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={leave}>
                  {t('direct.cancel')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setFailed(null);
                    try {
                      await onConfirm();
                      leave();
                    } catch {
                      setFailed(t('direct.confirmFailed'));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {confirmLabel}
                </Button>
              </div>
            </>
          )}
        </DirectDialog>
      ) : null}
    </>
  );
}
