'use client';

import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Whether a new board is private (private boards): read only by the people
 * added to it, starting with whoever makes it. Off unless ticked, so a
 * board is open to the workspace as before.
 */
export function PrivateChoice({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled: boolean;
}) {
  const { t } = useT();
  const explainId = useId();
  return (
    <div className="px-0.5">
      <label className="flex min-h-8 items-center gap-2 text-xs text-content">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={explainId}
          className="h-4 w-4 shrink-0 accent-accent"
        />
        {t('newBoard.private')}
      </label>
      <p id={explainId} className="px-1 text-[0.6875rem] text-faint">
        {t(checked ? 'newBoard.privateOn' : 'newBoard.privateOff')}
      </p>
    </div>
  );
}
