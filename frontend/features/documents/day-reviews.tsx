'use client';

import { CalendarCheckIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { localDay } from '../org-dates/org-date-model.ts';
import { reviewDay, reviewsComingUp } from './review-model.ts';

/** Reviews change seldom: asked again after a few minutes at most. */
const MY_REVIEWS_STALE_MS = 5 * 60_000;

/**
 * Documents to review on Your day: those that are yours to review, in
 * every workspace, whose review is past its day or due within two weeks,
 * below the shifts and in their style. Nothing at all when there are none.
 */
export function DayReviews({ now }: { now: Date | null }) {
  const { t } = useT();
  const today = now ? localDay(now) : null;
  const mine = useQuery({
    queryKey: ['my-document-reviews', today],
    queryFn: () => call(contracts['documents.reviewsMine'], { query: { on: today ?? '' } }),
    staleTime: MY_REVIEWS_STALE_MS,
    enabled: today !== null,
  });
  if (!today) return null;
  const reviews = reviewsComingUp(mine.data?.documents ?? [], today);
  if (reviews.length === 0) return null;
  return (
    <section aria-label={t('docReview.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {reviews.map(({ doc, review }) => {
          const due = review.standing === 'due';
          return (
            <li
              key={doc.id}
              data-day-review={doc.id}
              className={`relative flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors ${
                due
                  ? 'bg-accent/10 hover:bg-accent/15'
                  : 'bg-content/[0.03] hover:bg-content/[0.07]'
              }`}
            >
              <CalendarCheckIcon
                aria-hidden="true"
                size={16}
                weight={due ? 'fill' : 'regular'}
                className={`mt-0.5 shrink-0 ${due ? 'text-accent-soft' : 'text-muted'}`}
              />
              <span className="min-w-0 flex-1">
                <Link
                  href={documentHref(doc.workspaceId, doc.id)}
                  className="block truncate rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
                >
                  {t('docReview.day.title', { title: doc.title })}
                </Link>
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {t(due ? 'docReview.day.overdue' : 'docReview.day.soon', {
                    day: reviewDay(review.dueOn),
                    workspace: doc.workspaceName,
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
