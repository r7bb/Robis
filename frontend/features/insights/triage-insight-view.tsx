'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { triageHref } from '../../lib/links.ts';
import { decidedWords, waitWords } from './triage-insight-model.ts';

/**
 * Triage on Insights: for each board that uses it, the month's decisions, the
 * typical wait for one, and what waits now. Shown only where some board uses
 * triage, and only to members, who are the ones who decide.
 */
export function TriageInsightSection({ workspaceId }: { workspaceId: string }) {
  const triage = useQuery({
    queryKey: ['insights-triage', workspaceId],
    queryFn: () => call(contracts['insights.triage'], { params: { workspaceId } }),
  });
  if (!triage.data || triage.data.projects.length === 0) return null;
  const { days, minSample, projects } = triage.data;

  return (
    <section aria-labelledby="triage-insight-heading" className="mt-10">
      <h2 id="triage-insight-heading" className="text-sm font-semibold text-content">
        Triage
      </h2>
      <p className="mt-1 text-xs text-faint">
        The last {days} days on each board that uses triage. A typical wait is shown once{' '}
        {minSample} have been decided.
      </p>
      <ul className="mt-3 space-y-2">
        {projects.map((board) => (
          <li
            key={board.id}
            className="rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <Link
                href={triageHref(workspaceId, board.id)}
                className="min-w-0 truncate text-sm text-content hover:underline"
              >
                {board.name}
              </Link>
              <span className="text-xs text-muted">
                {board.waiting === 0
                  ? 'Nothing waiting'
                  : `${board.waiting} waiting, the longest ${waitWords(board.oldestWaitingHours ?? 0)}`}
              </span>
            </div>
            <p className="mt-1 text-xs text-faint">
              {decidedWords(board)}
              {board.medianHours === null
                ? ''
                : `; typically decided in ${waitWords(board.medianHours)}`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
