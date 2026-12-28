'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Work still waiting on an issue not yet done: "Blocked" to see, what it
 * waits on on hover and read aloud. The same on a board card and on the
 * home's list of what is yours.
 */
export function BlockedChip({ title }: { title: string }) {
  const { t } = useT();
  return (
    <span
      title={title}
      className="rounded-full border border-rose-400/40 bg-rose-400/10 px-1.5 py-0.5 text-[0.625rem] font-medium text-rose-300"
    >
      {t('board.blocked')}
      <span className="sr-only">: {title}</span>
    </span>
  );
}
