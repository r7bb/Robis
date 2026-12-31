'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type Register = ResponseOf<(typeof contracts)['committees.list']>;
export type Committee = Register['committees'][number];
export type CommitteeBody = BodyOf<(typeof contracts)['committees.create']>;

/**
 * The register sits under one key, which the realtime `committees.changed`
 * makes stale, so an open page reads it again when anyone changes it.
 */
const registerKey = (workspaceId: string) => ['committees', workspaceId] as const;

export function useCommittees(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: registerKey(workspaceId),
    queryFn: () => call(contracts['committees.list'], { params: { workspaceId } }),
    enabled,
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: registerKey(workspaceId) });
}

/** Add a committee, or change one when `committeeId` is given. */
export function useSaveCommittee(workspaceId: string, committeeId?: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: Partial<CommitteeBody>) =>
      committeeId
        ? call(contracts['committees.update'], { params: { workspaceId, committeeId }, body })
        : call(contracts['committees.create'], {
            params: { workspaceId },
            body: body as CommitteeBody,
          }),
    onSuccess: refresh,
  });
}

/** Take a committee off the register. */
export function useRemoveCommittee(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (committeeId: string) =>
      call(contracts['committees.remove'], { params: { workspaceId, committeeId } }),
    onSuccess: refresh,
  });
}
