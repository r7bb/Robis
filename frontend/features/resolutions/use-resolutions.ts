'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type Resolution = ResponseOf<(typeof contracts)['resolutions.list']>['resolutions'][number];
export type FixedSeat = Resolution['seats'][number];
export type NewResolution = BodyOf<(typeof contracts)['resolutions.create']>;
export type ResolutionAnswerBody = BodyOf<(typeof contracts)['resolutions.answer']>;

/** Under one key with the workspace, which the realtime `resolutions.changed` reads again. */
const resolutionsKey = (workspaceId: string) => ['resolutions', workspaceId] as const;

export function useResolutions(workspaceId: string) {
  return useQuery({
    queryKey: resolutionsKey(workspaceId),
    queryFn: () => call(contracts['resolutions.list'], { params: { workspaceId } }),
  });
}

/** After any change: the list, and a decision a passed one became. */
function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: resolutionsKey(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: ['decisions', workspaceId] }),
    ]);
}

export function useProposeResolution(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: NewResolution) =>
      call(contracts['resolutions.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

export function useAnswerResolution(workspaceId: string, resolutionId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: ResolutionAnswerBody) =>
      call(contracts['resolutions.answer'], { params: { workspaceId, resolutionId }, body }),
    onSettled: refresh,
  });
}

export function useWithdrawResolution(workspaceId: string, resolutionId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: () =>
      call(contracts['resolutions.withdraw'], { params: { workspaceId, resolutionId } }),
    onSettled: refresh,
  });
}
