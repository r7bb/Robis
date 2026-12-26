'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { ago } from '../../lib/time.ts';
import { type RuleRun, runLabel, runsWorthShowing } from './rule-model.ts';

/**
 * What a rule did lately: its last runs, newest first, each with the issue
 * it was about and any note (a chain stopped, an action that failed). The
 * changes it passed over are hidden until asked for, so the rest stand out.
 */

function RunRow({ workspaceId, run }: { workspaceId: string; run: RuleRun }) {
  const { t, locale } = useT();
  const tone = run.outcome === 'failed' ? 'text-danger-soft' : 'text-muted';
  return (
    <li className="py-1.5">
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
        <span className={`font-medium ${tone}`}>{runLabel(run.outcome, locale)}</span>
        {run.issue ? (
          <span className="min-w-0 truncate">
            <Link
              href={issueHref(workspaceId, run.issue.id)}
              className="font-mono text-faint hover:text-content"
            >
              {run.issue.key}
            </Link>{' '}
            <span className="text-content">{run.issue.title}</span>
          </span>
        ) : (
          <span className="text-faint">{t('ruleRuns.removedIssue')}</span>
        )}
        <time dateTime={new Date(run.at).toISOString()} className="text-faint">
          {ago(run.at)}
        </time>
      </p>
      {run.note ? (
        <p className="mt-0.5 max-w-[65ch] text-pretty text-xs text-faint">{run.note}</p>
      ) : null}
    </li>
  );
}

export function RuleRuns({ workspaceId, ruleId }: { workspaceId: string; ruleId: string }) {
  const [showAll, setShowAll] = useState(false);
  const { t, plural } = useT();
  const runs = useQuery({
    queryKey: ['automations', workspaceId, ruleId, 'runs'],
    queryFn: () => call(contracts['automations.runs'], { params: { workspaceId, ruleId } }),
  });
  if (runs.isPending) return <p className="text-xs text-faint">{t('ruleRuns.loading')}</p>;
  if (runs.isError) {
    return (
      <p role="alert" className="text-xs text-danger-soft">
        {t('ruleRuns.unloaded')}
      </p>
    );
  }
  const all = runs.data.runs;
  const shown = runsWorthShowing(all, showAll);
  const hidden = all.length - shown.length;
  return (
    <div className="space-y-1">
      {all.length === 0 ? (
        <p className="text-xs text-faint">{t('ruleRuns.notYet')}</p>
      ) : shown.length === 0 ? (
        <p className="text-xs text-faint">{t('ruleRuns.passedOver')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((run) => (
            <RunRow key={`${run.eventId}:${run.at}`} workspaceId={workspaceId} run={run} />
          ))}
        </ul>
      )}
      {hidden > 0 || showAll ? (
        <button
          type="button"
          className="text-xs text-faint underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? t('ruleRuns.hide') : plural('ruleRuns.show', hidden)}
        </button>
      ) : null}
    </div>
  );
}
