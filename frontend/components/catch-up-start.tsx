'use client';

import { CardsThreeIcon, CaretRightIcon } from '@phosphor-icons/react';
import { useT } from '../lib/i18n/locale-context.tsx';

/**
 * On the Inbox page, over the list: the way into catching up one card at a
 * time (catch-up-deck.tsx), with how many cards there are to go through.
 */
export function CatchUpStart({ count, onStart }: { count: number; onStart: () => void }) {
  const { t, plural } = useT();
  return (
    <div className="px-4 pb-3 sm:px-0">
      <button
        type="button"
        onClick={onStart}
        aria-haspopup="dialog"
        className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-line bg-raised px-4 py-2 text-left transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <CardsThreeIcon
          aria-hidden="true"
          className="h-5 w-5 shrink-0 text-accent-soft"
          weight="duotone"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-content">{t('deck.start')}</span>
          <span className="block text-xs text-muted">{plural('deck.unreadCards', count)}</span>
        </span>
        <CaretRightIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-faint" />
      </button>
    </div>
  );
}
