'use client';

import { DashboardsList } from '../../../../../features/dashboards/dashboards-list.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Dashboards: the Insights views each person checks most, kept in their own order. */
export default function DashboardsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.dashboards')} lead={t('dashboards.lead')}>
      <DashboardsList workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
