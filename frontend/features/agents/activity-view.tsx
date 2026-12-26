'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AgentBadge } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { formatDateTime, formatNumber } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { groupsOf, type RunGroup, runGroup, runGroupLabel } from '../workflows/run-source.ts';
import { ChangeTrail } from './change-trail.tsx';
import { WorkflowProposals } from './workflow-proposals.tsx';

type Activity = ResponseOf<(typeof contracts)['agents.activity']>;
type Stats = ResponseOf<(typeof contracts)['suggestions.stats']>;

/**
 * Watching agents (B6), for a workspace's admins: what people did with each
 * agent's changes, its latest runs step by step, and how the composer's
 * hints fare in use. Counts come first and a share only beside them, so a
 * 100% from one change never reads like a record.
 */

const time = { format: (d: Date) => formatDateTime(d) };

function share(part: number, whole: number) {
  return whole === 0 ? '' : ` (${Math.round((part / whole) * 100)}%)`;
}

const OUTCOME_STYLE = {
  ok: 'text-emerald-300',
  denied: 'text-amber-300',
  error: 'text-rose-300',
} as const;

export function ActivityView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const activity = useQuery({
    queryKey: ['agents-activity', workspaceId],
    queryFn: () => call(contracts['agents.activity'], { params: { workspaceId } }),
  });
  const stats = useQuery({
    queryKey: ['suggestion-stats', workspaceId],
    queryFn: () => call(contracts['suggestions.stats'], { params: { workspaceId } }),
  });

  if (activity.isError) {
    return (
      <p role="alert" className="mt-6 text-sm text-danger-soft">
        {t('agentWork.unloaded', { reason: (activity.error as Error).message })}
      </p>
    );
  }
  if (!activity.data) return <p className="mt-6 text-sm text-faint">{t('agentWork.loading')}</p>;

  return (
    <div className="mt-8 space-y-12">
      <Kept agents={activity.data.agents} />
      <WorkflowProposals workspaceId={workspaceId} />
      <ChangeTrail workspaceId={workspaceId} />
      <Runs activity={activity.data} />
      {stats.data && <Hints stats={stats.data} />}
    </div>
  );
}

function Kept({ agents }: { agents: Activity['agents'] }) {
  const { t } = useT();
  return (
    <section aria-labelledby="kept-heading">
      <h2 id="kept-heading" className="text-sm font-medium text-faint">
        {t('agentWork.keptHeading')}
      </h2>
      <p className="mt-1 max-w-[62ch] text-sm text-muted">{t('agentWork.keptLead')}</p>
      {agents.length === 0 ? (
        <p className="mt-3 text-sm text-faint">{t('agentWork.keptNone')}</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-raised">
          <table className="w-full min-w-[32rem] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs text-faint">
                <th className="px-4 py-2 font-medium">{t('agentWork.col.agent')}</th>
                <th className="px-4 py-2 font-medium">{t('agentWork.col.kept')}</th>
                <th className="px-4 py-2 font-medium">{t('agentWork.col.edited')}</th>
                <th className="px-4 py-2 font-medium">{t('agentWork.col.reverted')}</th>
                <th className="px-4 py-2 font-medium" title={t('agentWork.col.pendingTitle')}>
                  {t('agentWork.col.pending')}
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {agents.map((agent) => {
                const judged = agent.kept + agent.edited + agent.reverted;
                return (
                  <tr key={agent.id} className="border-t border-line">
                    <td className="border-t border-line px-4 py-2 text-content">
                      <span className="flex items-center gap-2">
                        {agent.name} <AgentBadge />
                      </span>
                    </td>
                    <td className="border-t border-line px-4 py-2 text-muted">
                      {agent.kept}
                      {share(agent.kept, judged)}
                    </td>
                    <td className="border-t border-line px-4 py-2 text-muted">
                      {agent.edited}
                      {share(agent.edited, judged)}
                    </td>
                    <td className="border-t border-line px-4 py-2 text-muted">
                      {agent.reverted}
                      {share(agent.reverted, judged)}
                    </td>
                    <td className="border-t border-line px-4 py-2 text-faint">{agent.pending}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** All runs, or only one workflow's, when more than one kind ran. */
function RunFilter({
  groups,
  shown,
  onChange,
}: {
  groups: RunGroup[];
  shown: RunGroup | null;
  onChange: (group: RunGroup | null) => void;
}) {
  const { t, locale } = useT();
  const choices: { value: RunGroup | null; label: string }[] = [
    { value: null, label: t('agentWork.runsAll') },
    ...groups.map((group) => ({ value: group, label: runGroupLabel(group, locale) })),
  ];
  return (
    <fieldset className="mt-3 flex flex-wrap gap-1 text-xs">
      <legend className="sr-only">{t('agentWork.runsOf')}</legend>
      {choices.map(({ value, label }) => (
        <button
          key={value ?? 'all'}
          type="button"
          aria-pressed={shown === value}
          onClick={() => onChange(value)}
          className={`rounded-full border px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
            shown === value
              ? 'border-accent-soft/40 bg-accent/10 text-content'
              : 'border-line text-muted hover:text-content'
          }`}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}

function Runs({ activity }: { activity: Activity }) {
  const { t, plural, locale } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<RunGroup | null>(null);
  const names = new Map(activity.agents.map((agent) => [agent.id, agent.name]));
  const groups = groupsOf(activity.runs.map((run) => run.source));
  const runs =
    shown === null ? activity.runs : activity.runs.filter((run) => runGroup(run.source) === shown);

  return (
    <section aria-labelledby="runs-heading">
      <h2 id="runs-heading" className="text-sm font-medium text-faint">
        {t('agentWork.runsHeading')}
      </h2>
      <p className="mt-1 max-w-[62ch] text-sm text-muted">{t('agentWork.runsLead')}</p>
      {groups.length > 1 ? <RunFilter groups={groups} shown={shown} onChange={setShown} /> : null}
      {runs.length === 0 ? (
        <p className="mt-3 text-sm text-faint">{t('agentWork.runsNone')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-raised">
          {runs.map((run) => {
            const refused = run.steps.filter((step) => step.outcome !== 'ok').length;
            const expanded = open === run.id;
            return (
              <li key={run.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : run.id)}
                  className="flex w-full flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-left text-sm transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
                >
                  <span className="text-content">
                    {names.get(run.agentId) ?? t('issue.removedAgent')}
                    <span className="ml-2 text-xs text-faint">
                      {runGroupLabel(runGroup(run.source), locale)}
                    </span>
                    {run.note ? (
                      <span className="mt-0.5 block text-xs text-muted">{run.note}</span>
                    ) : null}
                  </span>
                  <span className="text-xs tabular-nums text-muted">
                    {refused > 0
                      ? plural('agentWork.stepsNotOk', run.stepCount, { refused })
                      : plural('agentWork.steps', run.stepCount)}{' '}
                    ·{' '}
                    <time dateTime={String(run.startedAt)}>
                      {time.format(new Date(run.startedAt))}
                    </time>
                  </span>
                </button>
                {expanded && (
                  <ol className="space-y-1 border-t border-line px-4 py-3 font-mono text-xs">
                    {run.steps.map((step) => (
                      <li key={step.id} className="flex flex-wrap gap-x-3">
                        <span className="text-content">{step.tool}</span>
                        <span className={OUTCOME_STYLE[step.outcome]}>
                          {t(`agentWork.outcome.${step.outcome}`)} {step.status}
                        </span>
                        <span className="tabular-nums text-faint">{step.durationMs} ms</span>
                      </li>
                    ))}
                    {run.stepCount > run.steps.length && (
                      <li className="text-faint">
                        {plural('agentWork.moreSteps', run.stepCount - run.steps.length)}
                      </li>
                    )}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Hints({ stats }: { stats: Stats }) {
  const { t } = useT();
  const rows = [
    { key: 'duplicate', label: t('agentWork.hints.duplicate'), ...stats.live.duplicate },
    { key: 'priority', label: t('agentWork.hints.priority'), ...stats.live.priority },
  ];
  const offline = stats.offline.duplicate;

  return (
    <section aria-labelledby="hints-heading">
      <h2 id="hints-heading" className="text-sm font-medium text-faint">
        {t('agentWork.hintsHeading')}
      </h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        {rows.map((row) => {
          const total = row.accepted + row.dismissed;
          return (
            <div key={row.key} className="rounded-lg border border-line bg-raised px-4 py-3">
              <dt className="text-xs text-faint">{row.label}</dt>
              <dd className="mt-1 text-sm tabular-nums text-content">
                {t('agentWork.hintsUsed', {
                  accepted: row.accepted,
                  total,
                  share: share(row.accepted, total),
                  dismissed: row.dismissed,
                })}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-3 max-w-[70ch] text-xs text-muted">
        {t('agentWork.hintsOffline', {
          threshold: formatNumber(offline.threshold, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
          correct: offline.correctHints,
          hints: offline.hints,
          precision: offline.precision,
          found: offline.foundPairs,
          pairs: offline.pairs,
          recall: offline.recall,
        })}
      </p>
    </section>
  );
}
