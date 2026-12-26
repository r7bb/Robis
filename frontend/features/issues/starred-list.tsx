'use client';

import Link from 'next/link';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useStars } from './star-issue.tsx';

/**
 * The issues you starred here, for the Saved page beside your saved
 * messages: each with its key and status, opening the issue. Nothing when
 * there are none, as the page says how to keep things.
 */
export function StarredList({ workspaceId }: { workspaceId: string }) {
  const stars = useStars(workspaceId);
  const { t } = useT();
  const items = stars.data?.stars ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="saved-starred" className="mb-6">
      <h2 id="saved-starred" className="mb-2 text-sm font-semibold text-content">
        {t('saved.starred')}
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-raised">
        {items.map((star) => (
          <li key={star.issueId}>
            <Link
              href={`/workspaces/${workspaceId}/issues/${star.issueId}`}
              className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
            >
              <span className="w-16 shrink-0 font-mono text-xs text-faint">{star.key}</span>
              <span className="min-w-0 flex-1 truncate text-content">{star.title}</span>
              <StatusBadge status={star.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
