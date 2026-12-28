'use client';

import { isClosed } from '@robis/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useStars } from '../issues/star-issue.tsx';

const ROW =
  'flex min-h-8 items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * The issues you starred here, newest first, in the sidebar: one click to
 * each. Drawn only once there is one, so the rail stays quiet until then.
 */
export function StarredIssues({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const pathname = usePathname();
  const stars = useStars(workspaceId);
  const rows = stars.data?.stars ?? [];
  if (rows.length === 0) return null;
  return (
    <section className="space-y-1.5" aria-labelledby="starred-heading">
      <h2 id="starred-heading" className="px-2 text-[0.6875rem] font-medium text-faint">
        {t('sidebar.starred')}
      </h2>
      <ul className="space-y-px">
        {rows.map((star) => {
          const href = `/workspaces/${workspaceId}/issues/${star.issueId}`;
          const here = pathname === href;
          return (
            <li key={star.issueId}>
              <Link
                href={href}
                aria-current={here ? 'page' : undefined}
                className={`${ROW} ${here ? 'bg-raised text-content' : 'text-muted hover:bg-raised hover:text-content'}`}
              >
                <span className="shrink-0 font-mono text-[0.6875rem] text-faint">{star.key}</span>
                <span
                  className={`min-w-0 flex-1 truncate ${isClosed(star.status) ? 'line-through decoration-faint' : ''}`}
                >
                  {star.title}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
