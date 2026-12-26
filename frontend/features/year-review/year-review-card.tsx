'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { personHref } from '../../lib/links.ts';
import { meQuery } from '../../lib/me-query.ts';
import { inReviewSeason, longEnoughForReview, reviewYear } from './year-review-model.ts';

const DISMISSED_KEY = 'robis:year-review-dismissed';

/** The year this browser put the card away for, if any; storage can be unavailable. */
function dismissedYear(): number | null {
  try {
    const value = Number(window.localStorage.getItem(DISMISSED_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function dismiss(year: number) {
  try {
    window.localStorage.setItem(DISMISSED_KEY, String(year));
  } catch {
    // Kept for this visit only, then.
  }
}

/**
 * At the year's turn, a card at the top of the feed: your year in review is
 * ready, and one tap opens it. Put away, it stays away for that year, in
 * this browser only. Someone who joined in the year's last weeks, a
 * visitor trying Robis among them, is not offered one.
 */
export function YearReviewCard({ workspaceId, me }: { workspaceId: string; me: string | null }) {
  const [shown, setShown] = useState(false);
  const { t } = useT();
  const year = reviewYear(new Date());
  const account = useQuery(meQuery()).data?.user;
  useEffect(() => {
    setShown(inReviewSeason(new Date()) && dismissedYear() !== year);
  }, [year]);
  if (!shown || !me || !account) return null;
  if (!longEnoughForReview(account.createdAt ?? null, year)) return null;

  return (
    <section
      aria-labelledby="year-review-card"
      className="year-rise relative mt-4 overflow-hidden rounded-xl border border-accent/30 px-4 py-3"
      style={{
        background:
          'radial-gradient(120% 140% at 0% 0%, rgb(var(--accent) / 0.22), transparent 60%), rgb(var(--raised))',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="year-review-card" className="font-semibold text-content">
            {t('yearCard.ready', { year: String(year) })}
          </h2>
          <p className="text-sm text-muted">{t('yearCard.lead')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`${personHref(workspaceId, me)}#year`}
            className="rounded-full bg-accent px-3.5 py-1.5 text-sm font-semibold text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft active:scale-[0.98]"
          >
            {t('yearCard.see')}
          </Link>
          <button
            type="button"
            onClick={() => {
              dismiss(year);
              setShown(false);
            }}
            className="rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('yearCard.notNow')}
          </button>
        </div>
      </div>
    </section>
  );
}
