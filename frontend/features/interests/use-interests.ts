'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type RegisterPerson = ResponseOf<(typeof contracts)['interests.list']>['people'][number];
export type InterestEntry = RegisterPerson['entries'][number];
export type InterestBody = BodyOf<(typeof contracts)['interests.create']>;

const registerKey = (workspaceId: string) => ['interest-register', workspaceId] as const;

/** Every meeting's hints from your register; your own changes make them stale. */
const HINTS_KEY = ['interest-hints'] as const;

/**
 * Your day's registers due to confirm, across every workspace. No realtime
 * event carries the register, so your own changes and confirmations make
 * it stale here.
 */
const MY_DUE_KEY = ['my-interest-confirmations'] as const;

/** A confirmation grows old over months: asked again after a few minutes at most. */
const MY_DUE_STALE_MS = 5 * 60_000;

/** The register: everyone on it by name, with their entries and when they last confirmed. */
export function useInterestRegister(workspaceId: string) {
  return useQuery({
    queryKey: registerKey(workspaceId),
    queryFn: () => call(contracts['interests.list'], { params: { workspaceId } }),
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: registerKey(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: MY_DUE_KEY }),
      queryClient.invalidateQueries({ queryKey: HINTS_KEY }),
    ]);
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

/** Every workspace where you are due to confirm your register, for Your day. */
export function useMyDueRegisters() {
  return useQuery({
    queryKey: MY_DUE_KEY,
    queryFn: () => call(contracts['interests.dueMine']),
    staleTime: MY_DUE_STALE_MS,
  });
}

/** A meeting's agenda items and papers that mention a name you watch for, for you alone. */
export function useMeetingInterestHints(workspaceId: string, meetingId: string) {
  return useQuery({
    queryKey: [...HINTS_KEY, workspaceId, meetingId],
    queryFn: () =>
      call(contracts['interests.meetingHints'], { params: { workspaceId, meetingId } }),
  });
}
