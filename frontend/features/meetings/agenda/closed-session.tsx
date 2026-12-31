'use client';

import { LockSimpleIcon } from '@phosphor-icons/react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { AgendaItem } from './use-agenda.ts';

/**
 * A closed session item (organization mode) as the agenda card and the
 * pack show it: its title with a lock and "Closed session" for a reader
 * of closed items (members and up), or "Closed session item" in muted
 * words for anyone else, whom the server gives no title.
 */

/** The item's title, or "Closed session item" where it is hidden from the reader. */
export function ItemTitle({ item }: { item: AgendaItem }) {
  const { t } = useT();
  if (item.title !== null) return <>{item.title}</>;
  return (
    <span className="text-muted">
      <LockSimpleIcon aria-hidden="true" className="mr-1 inline size-3.5 align-[-0.125em]" />
      {t('meetingAgenda.closed.item')}
    </span>
  );
}

/** The words a screen reader hears for the item: its title, or "Closed session item". */
export function useItemTitleText(): (item: AgendaItem) => string {
  const { t } = useT();
  return (item) => item.title ?? t('meetingAgenda.closed.item');
}

/** The lock and "Closed session", for a closed item whose title the reader sees. */
export function ClosedMark({ item, className = '' }: { item: AgendaItem; className?: string }) {
  const { t } = useT();
  if (!item.closed || item.title === null) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-content/5 px-1.5 py-0.5 font-medium text-content ${className}`}
    >
      <LockSimpleIcon aria-hidden="true" className="size-3 shrink-0" />
      {t('meetingAgenda.closed.mark')}
    </span>
  );
}
