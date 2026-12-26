'use client';

import { type ReactNode, useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';

/**
 * A panel one of the board's actions opens (Templates, Repeats, Export
 * time, Save as template), as a modal dialog in the page's top layer. It
 * shows whether its action sits in the row or waits under More, where a
 * panel hung from the row would open unseen; it traps focus, closes on
 * Escape and gives focus back to whatever opened it.
 */
export function ToolDialog({
  title,
  onClose,
  width = 'w-[min(28rem,calc(100%-2rem))]',
  children,
}: {
  title: string;
  onClose: () => void;
  /** Its width, as a class; narrow for a few buttons, wider for a list. */
  width?: string;
  children: ReactNode;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const { t } = useT();
  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className={`palette m-0 mx-auto mt-[12vh] max-h-[76vh] overflow-y-auto rounded-xl border border-line bg-raised p-0 text-content shadow-pop backdrop:bg-black/50 ${width}`}
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 id={titleId} className="text-sm font-medium">
          {title}
        </h2>
        <button
          type="button"
          onClick={leave}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('board.close')}
        </button>
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </dialog>
  );
}
