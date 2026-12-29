'use client';

import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMyId } from '../../lib/use-people.ts';
import { seatOffersBrief, welcomeBriefHref } from './welcome-brief-model.ts';

/**
 * On a seat's page, for the person who holds it now or is about to, while
 * the term is new: a link to their welcome brief, which starts with this
 * seat's binder and the open work it owns.
 */
export function SeatBriefLink({
  workspaceId,
  terms,
}: {
  workspaceId: string;
  terms: readonly { userId: string | null; startsOn: string; endsOn: string; state: string }[];
}) {
  const { t } = useT();
  const me = useMyId();
  if (!seatOffersBrief(terms, me)) return null;
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card">
      <p className="min-w-0 text-sm text-pretty">
        <span className="font-semibold text-content">{t('brief.seatLinkTitle')}</span>{' '}
        <span className="text-muted">{t('brief.seatLinkLead')}</span>
      </p>
      <Link
        href={welcomeBriefHref(workspaceId)}
        className="inline-flex min-h-10 items-center rounded-md border border-line bg-surface px-3 text-sm font-medium text-content transition-colors hover:border-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('brief.seatLink')}
      </Link>
    </div>
  );
}
