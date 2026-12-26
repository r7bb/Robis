'use client';

import { contracts, type DashboardWidget, mayViewWidget, type Role } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useId } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { BreakdownSection } from '../insights/breakdown-view.tsx';
import { CyclesNowSection } from '../insights/cycles-now-view.tsx';
import { flowKey, sampleNote } from '../insights/flow-model.ts';
import { HealthSection } from '../insights/health-view.tsx';
import { InsightsView } from '../insights/insights-view.tsx';
import { ThroughputBars } from '../insights/throughput-bars.tsx';
import { TriageInsightSection } from '../insights/triage-insight-view.tsx';
import { WorkloadSection } from '../insights/workload-view.tsx';
import { WIDGET_NAMES } from './dashboard-model.ts';

/**
 * One widget on a dashboard: the Insights view it names, drawn by the same
 * component the Insights page uses, with the choices it was pinned with.
 * A view the reader's role does not see on Insights says so here too.
 */
export function WidgetView({
  workspaceId,
  widget,
  role,
}: {
  workspaceId: string;
  widget: DashboardWidget;
  role: Role | undefined;
}) {
  const { t } = useT();
  // Until the role is known, a view that depends on it waits.
  if (!role) return <WidgetSkeleton />;
  if (!mayViewWidget(role, widget.kind)) {
    return <QuietWidget kind={widget.kind} line={t('dashboards.notForYou')} />;
  }
  switch (widget.kind) {
    case 'flow':
      return <InsightsView workspaceId={workspaceId} projectId={widget.options.projectId} />;
    case 'throughput':
      return <ThroughputWidget workspaceId={workspaceId} projectId={widget.options.projectId} />;
    case 'cycles':
      return (
        <CyclesNowSection
          workspaceId={workspaceId}
          projectId={widget.options.projectId}
          className=""
          whenEmpty={<QuietWidget kind="cycles" line={t('dashboards.none.cycles')} />}
        />
      );
    case 'workload':
      return (
        <WorkloadSection
          workspaceId={workspaceId}
          className=""
          whenEmpty={<QuietWidget kind="workload" line={t('dashboards.none.workload')} />}
        />
      );
    case 'breakdown':
      return <BreakdownSection workspaceId={workspaceId} preset={widget.options} className="" />;
    case 'triage':
      return (
        <TriageInsightSection
          workspaceId={workspaceId}
          projectId={widget.options.projectId}
          className=""
          whenEmpty={<QuietWidget kind="triage" line={t('dashboards.none.triage')} />}
        />
      );
    case 'health':
      return <HealthSection workspaceId={workspaceId} className="" />;
  }
}

/** A view with nothing to draw: its heading, and a line on why. */
function QuietWidget({ kind, line }: { kind: DashboardWidget['kind']; line: string }) {
  const { t } = useT();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="text-sm font-semibold text-content">
        {t(WIDGET_NAMES[kind])}
      </h2>
      <p className="mt-3 rounded-xl border border-line/70 bg-raised px-4 py-3 text-xs text-muted shadow-card">
        {line}
      </p>
    </section>
  );
}

function WidgetSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-40 animate-pulse rounded-xl border border-line/60 bg-raised/70 motion-reduce:animate-none"
    />
  );
}

/**
 * Issues finished each week on each active board, or one board: the bars
 * from the flow cards on their own, read from the same figures.
 */
function ThroughputWidget({ workspaceId, projectId }: { workspaceId: string; projectId?: string }) {
  const { t, locale } = useT();
  const headingId = useId();
  const flow = useQuery({
    queryKey: flowKey(workspaceId),
    queryFn: () => call(contracts['insights.flow'], { params: { workspaceId } }),
  });
  if (flow.isPending) return <WidgetSkeleton />;
  if (!flow.data) return <QuietWidget kind="throughput" line={t('insights.flow.failed')} />;
  const shown = flow.data.projects.filter((project) => !projectId || project.id === projectId);
  if (shown.length === 0) {
    return (
      <QuietWidget
        kind="throughput"
        line={t(projectId ? 'dashboards.boardGone' : 'insights.flow.none')}
      />
    );
  }
  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={headingId} className="text-sm font-semibold text-content">
          {t('dashboards.kind.throughput')}
        </h2>
        <p className="text-xs text-faint">
          {t('insights.flow.window', { count: String(flow.data.weeks) })}
        </p>
      </div>
      <ul className="mt-3 space-y-2.5">
        {shown.map((project) => (
          <li
            key={project.id}
            className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
          >
            <Link
              href={boardHref(workspaceId, project.id)}
              className="block truncate rounded-sm text-sm font-medium text-content underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {project.name}
            </Link>
            <div className="mt-3">
              {project.throughput ? (
                <ThroughputBars
                  counts={project.throughput}
                  since={flow.data.since}
                  locale={locale}
                />
              ) : (
                <p className="text-pretty text-xs leading-relaxed text-muted">
                  {sampleNote(project, flow.data, locale)}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
