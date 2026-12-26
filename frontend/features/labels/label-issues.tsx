'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { moreIssues } from '../../lib/label-title.ts';

/**
 * Where a label is used, opened from its count on the Labels page: the
 * issues carrying it across every project, open work first, so it can be
 * weighed before it is merged, renamed or deleted.
 */
export function LabelIssues({ workspaceId, labelId }: { workspaceId: string; labelId: string }) {
  const { t, locale } = useT();
  // Under ['labels', workspace], so a label change refreshes it with the list.
  const list = useQuery({
    queryKey: ['labels', workspaceId, labelId, 'issues'],
    queryFn: () => call(contracts['labels.issues'], { params: { workspaceId, labelId } }),
  });

  if (list.isPending) {
    return (
      <div className="mt-2 space-y-1.5" aria-busy="true">
        <div className="h-4 w-2/3 animate-pulse rounded-md bg-surface motion-reduce:animate-none" />
        <div className="h-4 w-1/2 animate-pulse rounded-md bg-surface motion-reduce:animate-none" />
      </div>
    );
  }
  if (list.isError) return <InlineError>{t('labels.issuesFailed')}</InlineError>;

  const { issues, total } = list.data;
  const more = moreIssues(total, issues.length, locale);
  return (
    <div className="mt-2">
      <ul className="divide-y divide-line/50 rounded-lg border border-line/60">
        {issues.map((issue) => (
          <li key={issue.id}>
            <Link
              href={`/workspaces/${workspaceId}/issues/${issue.id}`}
              className="flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-surface focus-visible:bg-surface"
            >
              <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                {issue.key}
              </span>
              <span className="min-w-0 flex-1 truncate">{issue.title}</span>
              <span className="hidden shrink-0 text-xs text-faint sm:inline">
                {issue.projectName}
              </span>
              <span className="shrink-0">
                <StatusBadge status={issue.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {more ? <p className="mt-1.5 text-xs text-faint">{more}</p> : null}
    </div>
  );
}
