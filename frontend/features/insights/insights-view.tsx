'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, useId } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import {
  durationLabel,
  type Flow,
  flowKey,
  type ProjectFlow,
  sampleNote,
  spreadSentence,
  untimedNote,
  waitLines,
} from './flow-model.ts';
import { ThroughputBars } from './throughput-bars.tsx';

/**
 * How long work takes and how much gets done (Phase 6), a card per active
 * project, worked out from the status changes in the audit trail when the
 * page opens and kept live by the board's own events. A project with too
 * few finished issues says so in counts rather than drawing a guess.
 */
export function InsightsView({
  workspaceId,
  projectId,
  action,
}: {
  workspaceId: string;
  /** Only this board's card, as a dashboard pins it; every active board when left out. */
  projectId?: string;
  /** Beside the heading, such as Add to dashboard. */
  action?: ReactNode;
}) {
  const { t } = useT();
  const headingId = useId();
  const flow = useQuery({
    queryKey: flowKey(workspaceId),
    queryFn: () => call(contracts['insights.flow'], { params: { workspaceId } }),
  });

  if (flow.isPending) return <FlowSkeleton />;
  if (!flow.data) {
    return (
      <p role="alert" className="text-sm text-muted">
        {t('insights.flow.failed')}
      </p>
    );
  }
  const shown = projectId
    ? flow.data.projects.filter((project) => project.id === projectId)
    : flow.data.projects;
  if (shown.length === 0) {
    return (
      <p className="text-sm text-muted">
        {t(projectId ? 'dashboards.boardGone' : 'insights.flow.none')}
      </p>
    );
  }

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={headingId} className="text-sm font-semibold text-content">
          {t('insights.flow.heading')}
        </h2>
        <div className="flex items-center gap-3">
          <p className="text-xs text-faint">
            {t('insights.flow.window', { count: String(flow.data.weeks) })}
          </p>
          {action}
        </div>
      </div>
      {flow.isError ? (
        <p role="status" className="mt-2 text-xs text-muted">
          {t('insights.flow.stale')}
        </p>
      ) : null}
      <ul className="mt-3 space-y-2.5">
        {shown.map((project) => (
          <li key={project.id}>
            <FlowCard workspaceId={workspaceId} project={project} flow={flow.data} />
          </li>
        ))}
      </ul>
      <HowItIsWorkedOut minSample={flow.data.minSample} />
    </section>
  );
}

function FlowCard({
  workspaceId,
  project,
  flow,
}: {
  workspaceId: string;
  project: ProjectFlow;
  flow: Flow;
}) {
  const { t, plural, locale } = useT();
  const note = sampleNote(project, flow, locale);
  const untimed = untimedNote(project, locale);
  return (
    <article className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-medium leading-tight text-content">
          <Link
            href={boardHref(workspaceId, project.id)}
            className="block truncate rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {project.name}
          </Link>
          <span className="font-mono text-[0.6875rem] font-normal text-faint">{project.key}</span>
        </p>
        <p className="shrink-0 text-xs tabular-nums text-muted">
          {plural('insights.flow.finished', project.finished, {
            count: String(project.finished),
          })}
        </p>
      </header>

      {project.cycleTime || project.throughput ? (
        <div className="mt-4 grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          {project.cycleTime ? (
            <div className="min-w-0">
              <p className="text-xs text-faint">{t('insights.flow.median')}</p>
              <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums text-content">
                {durationLabel(project.cycleTime.medianSeconds, locale)}
              </p>
              <p className="mt-1 text-pretty text-xs leading-relaxed text-muted">
                {spreadSentence(project.cycleTime, locale)}{' '}
                {plural('insights.flow.from', project.measured, {
                  count: String(project.measured),
                })}
              </p>
            </div>
          ) : (
            <p className="text-pretty text-xs leading-relaxed text-muted">{note}</p>
          )}
          {project.throughput ? (
            <ThroughputBars counts={project.throughput} since={flow.since} locale={locale} />
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-pretty text-xs leading-relaxed text-muted">{note}</p>
      )}
      <WaitsOf project={project} />
      {untimed ? <p className="mt-2 text-xs text-faint">{untimed}</p> : null}
    </article>
  );
}

/** Where finished work waited: the median time in progress and in review. */
function WaitsOf({ project }: { project: ProjectFlow }) {
  const { t, locale } = useT();
  const lines = waitLines(project, locale);
  if (lines.length === 0) return null;
  return (
    <div className="mt-4 border-t border-line/60 pt-3">
      <p className="text-xs text-faint">{t('insights.flow.waitedIn')}</p>
      <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-xs tabular-nums">
        {lines.map((line) => (
          <div key={line.status} className="flex items-baseline gap-2">
            <dt className="text-muted">{line.status}</dt>
            <dd className="font-medium text-content">{durationLabel(line.seconds, locale)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The rules behind the numbers, for anyone who wants to check them. */
function HowItIsWorkedOut({ minSample }: { minSample: number }) {
  const { t } = useT();
  return (
    <details className="group mt-5 rounded-lg text-xs text-muted">
      <summary className="cursor-pointer rounded-sm text-faint underline-offset-4 hover:text-muted hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {t('insights.how.title')}
      </summary>
      <ul className="mt-2 max-w-[65ch] list-disc space-y-1 pl-5 leading-relaxed">
        <li>{t('insights.how.finished')}</li>
        <li>{t('insights.how.cycle')}</li>
        <li>{t('insights.how.waits')}</li>
        <li>{t('insights.how.throughput')}</li>
        <li>{t('insights.how.sample', { min: String(minSample) })}</li>
      </ul>
    </details>
  );
}

function FlowSkeleton() {
  const { t } = useT();
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={t('insights.flow.working')}
      className="space-y-2.5"
    >
      {[0, 1].map((n) => (
        <div
          key={n}
          className="h-36 animate-pulse rounded-xl motion-reduce:animate-none border border-line/60 bg-raised/70"
        />
      ))}
    </div>
  );
}
