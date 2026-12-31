'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type Register = ResponseOf<(typeof contracts)['delegations.list']>;
export type Delegation = Register['delegations'][number];
export type DelegationBody = BodyOf<(typeof contracts)['delegations.create']>;

/**
 * The register sits under one key, which the realtime `delegations.changed`
 * makes stale, so an open page reads it again when anyone changes it.
 */
const registerKey = (workspaceId: string) => ['delegations', workspaceId] as const;

/** Your day's delegations to review, across every workspace. */
const MY_REVIEWS_KEY = ['my-delegation-reviews'] as const;

/** Reviews change seldom: asked again after a few minutes at most. */
const MY_REVIEWS_STALE_MS = 5 * 60_000;

export function useRegister(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: registerKey(workspaceId),
    queryFn: () => call(contracts['delegations.list'], { params: { workspaceId } }),
    enabled,
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: registerKey(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: MY_REVIEWS_KEY }),
    ]);
}

/** Add a delegation, or change one when `delegationId` is given. */
export function useSaveDelegation(workspaceId: string, delegationId?: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: DelegationBody) =>
      delegationId
        ? call(contracts['delegations.update'], { params: { workspaceId, delegationId }, body })
        : call(contracts['delegations.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** End a delegation today; it stays in the register, marked ended. */
export function useEndDelegation(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (delegationId: string) =>
      call(contracts['delegations.end'], { params: { workspaceId, delegationId } }),
    onSuccess: refresh,
  });
}

export function useMyDelegationReviews(today: string | null) {
  return useQuery({
    queryKey: [...MY_REVIEWS_KEY, today],
    queryFn: () => call(contracts['delegations.reviewsMine'], { query: { on: today ?? '' } }),
    staleTime: MY_REVIEWS_STALE_MS,
    enabled: today !== null,
  });
}
