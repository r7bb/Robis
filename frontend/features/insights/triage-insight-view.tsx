'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { triageHref } from '../../lib/links.ts';
import { decidedWords, waitWords } from './triage-insight-model.ts';

/**
 * Triage on Insights: for each board that uses it, the month's decisions, the
 * typical wait for one, and what waits now. Shown only where some board uses
 * triage, and only to members, who are the ones who decide.
 */
export function TriageInsightSection({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const triage = useQuery({
    queryKey: ['insights-triage', workspaceId],
    queryFn: () => call(contracts['insights.triage'], { params: { workspaceId } }),
  });
  if (!triage.data || triage.data.projects.length === 0) return null;
  const { days, minSample, projects } = triage.data;

  return (
    <section aria-labelledby="triage-insight-heading" className="mt-10">
      <h2 id="triage-insight-heading" className="text-sm font-semibold text-content">
        {t('triage.title')}
      </h2>
      <p className="mt-1 text-xs text-faint">
        {t('insights.triage.lead', { days: String(days), min: String(minSample) })}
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
                  ? t('triage.nothingWaiting')
                  : t('insights.triage.waiting', {
                      count: String(board.waiting),
                      wait: waitWords(board.oldestWaitingHours ?? 0, locale),
                    })}
              </span>
            </div>
            <p className="mt-1 text-xs text-faint">
              {decidedWords(board, locale)}
              {board.medianHours === null
                ? ''
                : t('insights.triage.typically', { wait: waitWords(board.medianHours, locale) })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
