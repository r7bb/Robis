'use client';

import { useParams } from 'next/navigation';
import { DashboardView } from '../../../../../../features/dashboards/dashboard-view.tsx';
import { useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';

/** One dashboard: its pinned Insights views, two across on a wide screen. */
export default function DashboardPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { dashboardId } = useParams<{ dashboardId: string }>();
  return <DashboardView workspaceId={workspaceId} dashboardId={dashboardId} role={role} />;
}
