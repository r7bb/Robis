'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type RegisterPerson = ResponseOf<(typeof contracts)['interests.list']>['people'][number];
export type InterestEntry = RegisterPerson['entries'][number];
export type InterestBody = BodyOf<(typeof contracts)['interests.create']>;

const registerKey = (workspaceId: string) => ['interest-register', workspaceId] as const;

/** The register: everyone on it by name, with their entries and when they last confirmed. */
export function useInterestRegister(workspaceId: string) {
  return useQuery({
    queryKey: registerKey(workspaceId),
    queryFn: () => call(contracts['interests.list'], { params: { workspaceId } }),
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: registerKey(workspaceId) });
}

/** Add one of your entries, or change one when `entryId` is given. */
export function useSaveInterest(workspaceId: string, entryId?: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: InterestBody) =>
      entryId
        ? call(contracts['interests.update'], { params: { workspaceId, entryId }, body })
        : call(contracts['interests.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** Remove one of your entries. */
export function useRemoveInterest(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (entryId: string) =>
      call(contracts['interests.remove'], { params: { workspaceId, entryId } }),
    onSuccess: refresh,
  });
}

/** Say your register is complete and up to date as of now. */
export function useConfirmRegister(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: () => call(contracts['interests.confirm'], { params: { workspaceId } }),
    onSuccess: refresh,
  });
}
