import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type Initiative = ResponseOf<(typeof contracts)['initiatives.list']>['initiatives'][number];
export type InitiativeDetail = ResponseOf<(typeof contracts)['initiatives.get']>;

/** Every initiative query in a workspace, the list and each one, refreshed together. */
export const initiativesKey = (workspaceId: string) => ['initiatives', workspaceId] as const;

/** The workspace's initiatives with their numbers. */
export function useInitiatives(workspaceId: string) {
  return useQuery({
    queryKey: initiativesKey(workspaceId),
    queryFn: () => call(contracts['initiatives.list'], { params: { workspaceId } }),
  });
}

/** One initiative with its boards. */
export function useInitiative(workspaceId: string, initiativeId: string) {
  return useQuery({
    queryKey: [...initiativesKey(workspaceId), initiativeId],
    queryFn: () => call(contracts['initiatives.get'], { params: { workspaceId, initiativeId } }),
  });
}

/** The page of one initiative. */
export function initiativeHref(workspaceId: string, initiativeId: string): string {
  return `/workspaces/${workspaceId}/initiatives/${initiativeId}`;
}
