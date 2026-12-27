'use client';

import { can, type DashboardWidget } from '@robis/shared';
import { AddToDashboard } from '../../../../../features/dashboards/add-to-dashboard.tsx';
import { BreakdownSection } from '../../../../../features/insights/breakdown-view.tsx';
import { CyclesNowSection } from '../../../../../features/insights/cycles-now-view.tsx';
import { HealthSection } from '../../../../../features/insights/health-view.tsx';
import { InsightsView } from '../../../../../features/insights/insights-view.tsx';
import { TriageInsightSection } from '../../../../../features/insights/triage-insight-view.tsx';
import { WorkloadSection } from '../../../../../features/insights/workload-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { INSIGHTS_TABS } from '../../../../../lib/page-tabs.ts';

/** How long work takes and how much gets done, and for admins how the server runs (Phase 6). */
export default function InsightsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  // Each view can be pinned to a dashboard as it is shown now.
  const pin = (widget: DashboardWidget) => (
    <AddToDashboard workspaceId={workspaceId} widget={widget} />
  );
  return (
    <PageFrame
      title={t('nav.insights')}
      lead={t('insights.lead')}
      tabs={<PageTabs tabs={INSIGHTS_TABS} label={t('insights.tabs')} />}
    >
      <InsightsView workspaceId={workspaceId} action={pin({ kind: 'flow', options: {} })} />
      <CyclesNowSection workspaceId={workspaceId} action={pin({ kind: 'cycles', options: {} })} />
      <WorkloadSection workspaceId={workspaceId} action={pin({ kind: 'workload', options: {} })} />
      <BreakdownSection
        workspaceId={workspaceId}
        action={(options) => pin({ kind: 'breakdown', options })}
      />
      {role && can(role, 'issue:create') ? (
        <TriageInsightSection
          workspaceId={workspaceId}
          action={pin({ kind: 'triage', options: {} })}
        />
      ) : null}
      {role && can(role, 'health:read') ? (
        <HealthSection workspaceId={workspaceId} action={pin({ kind: 'health', options: {} })} />
      ) : null}
    </PageFrame>
  );
}
