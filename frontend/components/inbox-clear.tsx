'use client';

import { CheckCircleIcon } from '@phosphor-icons/react';
import { useT } from '../lib/i18n/locale-context.tsx';

/**
 * Priority with nothing left in it: a calm moment instead of one grey line.
 * A tick in the accent colour, "You're clear", and what lands here next.
 * It fades in once, and only where motion is welcome (`page-in` runs only
 * without reduced motion); nothing in it moves after that.
 */
export function InboxClear({
  line,
  elsewhere = null,
}: {
  line: string;
  /** Unread entries in another tab, and the way to them. */
  elsewhere?: { line: string; name: string; onOpen: () => void } | null;
}) {
  const { t } = useT();
  return (
    <div className="page-in flex flex-col items-center px-6 py-8 text-center">
      <CheckCircleIcon aria-hidden="true" weight="fill" className="size-9 text-accent" />
      <p className="mt-3 text-base font-semibold text-content">{t('inbox.clear')}</p>
      <p className="mt-1 max-w-xs text-sm text-muted">{line}</p>
      {elsewhere ? (
        <p className="mt-3 flex flex-wrap items-center justify-center gap-x-2 text-sm text-muted">
          {elsewhere.line}
          <button
            type="button"
            onClick={elsewhere.onOpen}
            className="min-h-11 rounded px-1.5 font-medium text-accent-soft underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-0"
          >
            {t('inbox.open', { name: elsewhere.name })}
          </button>
        </p>
      ) : null}
    </div>
  );
}
