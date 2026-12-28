'use client';

import { CopySimpleIcon, PushPinIcon } from '@phosphor-icons/react';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** A question whose answer is marked. */
export function SolvedChip() {
  const { t } = useT();
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6875rem] font-medium text-emerald-300 ring-1 ring-emerald-400/30">
      <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3 w-3" fill="none">
        <path
          d="m3.5 8.5 3 3 6-7"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {t('thread.solved')}
    </span>
  );
}

/** A thread an admin pinned to the top of its space. */
export function PinnedChip() {
  const { t } = useT();
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[0.6875rem] font-medium text-accent-soft ring-1 ring-accent/30">
      <PushPinIcon aria-hidden="true" weight="fill" className="h-3 w-3" />
      {t('thread.pinned')}
    </span>
  );
}

/** A thread marked a duplicate of one asked before. */
export function DuplicateChip() {
  const { t } = useT();
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[0.6875rem] font-medium text-muted ring-1 ring-line">
      <CopySimpleIcon aria-hidden="true" className="h-3 w-3" />
      {t('thread.askedBeforeMark')}
    </span>
  );
}
