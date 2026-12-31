'use client';

import { HandshakeIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reviewDay } from '../documents/review-model.ts';
import { localDay } from '../org-dates/org-date-model.ts';
import { delegationHref } from './delegation-model.ts';
import { useMyDelegationReviews } from './use-delegations.ts';

/**
 * Delegations to review on Your day, for owners and admins: those in every
 * workspace where they keep the register whose review day is today or past
 * and that have not ended, the longest waiting first, in the style of the
 * risks to review. Each row opens the delegation in the register. Nothing
 * at all when there are none.
 */
export function DayDelegations({ now }: { now: Date | null }) {
  const { t } = useT();
  const today = now ? localDay(now) : null;
  const mine = useMyDelegationReviews(today);
  const list = mine.data?.delegations ?? [];
  if (!today || list.length === 0) return null;
  return (
    <section aria-label={t('delegations.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {list.map((delegation) => {
          const late = delegation.reviewOn < today;
          return (
            <li
              key={delegation.id}
              data-day-delegation={delegation.id}
              className={`relative flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors ${
                late
                  ? 'bg-accent/10 hover:bg-accent/15'
                  : 'bg-content/[0.03] hover:bg-content/[0.07]'
              }`}
            >
              <HandshakeIcon
                aria-hidden="true"
                size={16}
                weight={late ? 'fill' : 'regular'}
                className={`mt-0.5 shrink-0 ${late ? 'text-accent-soft' : 'text-muted'}`}
              />
              <span className="min-w-0 flex-1">
                <Link
                  href={delegationHref(delegation.workspaceId, delegation.id)}
                  className="block truncate rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
                >
                  {t('delegations.day.title', { what: delegation.what })}
                </Link>
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {t(late ? 'delegations.day.overdue' : 'delegations.day.due', {
                    day: reviewDay(delegation.reviewOn),
                    workspace: delegation.workspaceName,
                  })}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
