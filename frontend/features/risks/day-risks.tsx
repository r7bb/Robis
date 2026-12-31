'use client';

import { ShieldWarningIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reviewDay } from '../documents/review-model.ts';
import { localDay } from '../org-dates/org-date-model.ts';
import { riskHref } from './risk-model.ts';
import { useMyRiskReviews } from './use-risks.ts';

/**
 * Risks to review on Your day: the risks you own, in every workspace,
 * whose review day is today or past and that are not closed, the longest
 * waiting first, below the document reviews and in their style. Each row
 * opens the risk. Nothing at all when there are none.
 */
export function DayRisks({ now }: { now: Date | null }) {
  const { t } = useT();
  const today = now ? localDay(now) : null;
  const mine = useMyRiskReviews(today);
  const list = mine.data?.risks ?? [];
  if (!today || list.length === 0) return null;
  return (
    <section aria-label={t('risks.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {list.map((risk) => {
          const late = risk.reviewOn < today;
          return (
            <li
              key={risk.id}
              data-day-risk={risk.key}
              className={`relative flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors ${
                late
                  ? 'bg-accent/10 hover:bg-accent/15'
                  : 'bg-content/[0.03] hover:bg-content/[0.07]'
              }`}
            >
              <ShieldWarningIcon
                aria-hidden="true"
                size={16}
                weight={late ? 'fill' : 'regular'}
                className={`mt-0.5 shrink-0 ${late ? 'text-accent-soft' : 'text-muted'}`}
              />
              <span className="min-w-0 flex-1">
                <Link
                  href={riskHref(risk.workspaceId, risk.id)}
                  className="block truncate rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
                >
                  {t('risks.day.title', { key: risk.key, title: risk.title })}
                </Link>
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {t(late ? 'risks.day.overdue' : 'risks.day.due', {
                    day: reviewDay(risk.reviewOn),
                    workspace: risk.workspaceName,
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
