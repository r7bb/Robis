'use client';

import { can } from '@robis/shared';
import { BreakdownSection } from '../../../../../features/insights/breakdown-view.tsx';
import { CyclesNowSection } from '../../../../../features/insights/cycles-now-view.tsx';
import { HealthSection } from '../../../../../features/insights/health-view.tsx';
import { InsightsView } from '../../../../../features/insights/insights-view.tsx';
import { TriageInsightSection } from '../../../../../features/insights/triage-insight-view.tsx';
import { WorkloadSection } from '../../../../../features/insights/workload-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** How long work takes and how much gets done, and for admins how the server runs (Phase 6). */
export default function InsightsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.insights')} lead={t('insights.lead')}>
      <InsightsView workspaceId={workspaceId} />
      <CyclesNowSection workspaceId={workspaceId} />
      <WorkloadSection workspaceId={workspaceId} />
      <BreakdownSection workspaceId={workspaceId} />
      {role && can(role, 'issue:create') ? (
        <TriageInsightSection workspaceId={workspaceId} />
      ) : null}
      {role && can(role, 'health:read') ? <HealthSection workspaceId={workspaceId} /> : null}
    </PageFrame>
  );
}
