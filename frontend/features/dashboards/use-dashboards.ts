'use client';

import { contracts, type DashboardWidget } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { type Dashboard, dashboardKey, dashboardsKey } from './dashboard-model.ts';

/** What a change sends: any of the name, sharing and the views in order. */
export type DashboardPatch = { name?: string; shared?: boolean; widgets?: DashboardWidget[] };

/** Your dashboards and the shared ones, by name. */
export function useDashboards(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: dashboardsKey(workspaceId),
    queryFn: () => call(contracts['dashboards.list'], { params: { workspaceId } }),
    enabled,
    staleTime: 30_000,
  });
}

/** One dashboard, yours or shared. */
export function useDashboard(workspaceId: string, dashboardId: string) {
  return useQuery({
    queryKey: dashboardKey(workspaceId, dashboardId),
    queryFn: () => call(contracts['dashboards.get'], { params: { workspaceId, dashboardId } }),
  });
}

/** Make a dashboard; the answer is the dashboard made. */
export function useCreateDashboard(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; shared?: boolean; widgets?: DashboardWidget[] }) =>
      call(contracts['dashboards.create'], { params: { workspaceId }, body }),
    onSuccess: ({ dashboard }) => {
      queryClient.setQueryData(dashboardKey(workspaceId, dashboard.id), { dashboard });
      return queryClient.invalidateQueries({ queryKey: dashboardsKey(workspaceId), exact: true });
    },
  });
}

/**
 * Change a dashboard, shown at once: the page moves as it is asked to and
 * goes back if the server says no.
 */
export function useUpdateDashboard(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ dashboardId, patch }: { dashboardId: string; patch: DashboardPatch }) =>
      call(contracts['dashboards.update'], { params: { workspaceId, dashboardId }, body: patch }),
    onMutate: async ({ dashboardId, patch }) => {
      const key = dashboardKey(workspaceId, dashboardId);
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<{ dashboard: Dashboard }>(key);
      if (before) {
        queryClient.setQueryData(key, { dashboard: { ...before.dashboard, ...patch } });
      }
      return { key, before };
    },
    onError: (_error, _vars, context) => {
      if (context?.before) queryClient.setQueryData(context.key, context.before);
    },
    onSuccess: ({ dashboard }) => {
      queryClient.setQueryData(dashboardKey(workspaceId, dashboard.id), { dashboard });
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: dashboardsKey(workspaceId), exact: true }),
  });
}

/** Delete a dashboard. */
export function useDeleteDashboard(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dashboardId: string) =>
      call(contracts['dashboards.delete'], { params: { workspaceId, dashboardId } }),
    onSuccess: (_answer, dashboardId) => {
      // Dropped first, so the page does not ask again for what is gone.
      queryClient.removeQueries({ queryKey: dashboardKey(workspaceId, dashboardId) });
      return queryClient.invalidateQueries({ queryKey: dashboardsKey(workspaceId), exact: true });
    },
  });
}
