'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import type { DayRange } from '../attendance/attendance-model.ts';

export type ServiceRecord = ResponseOf<(typeof contracts)['serviceHours.record']>;
export type ServiceEntry = ServiceRecord['mine']['entries'][number];
export type LogBody = BodyOf<(typeof contracts)['serviceHours.log']>;

/**
 * Every service hours query of a workspace starts here, so one change, or
 * the realtime `service_hours.changed`, refreshes them all.
 */
const hoursKey = (workspaceId: string) => ['service-hours', workspaceId] as const;

/**
 * The record for a range: the reader's own entries and sums, and for an
 * owner or admin everyone's. The last range stays on screen while the
 * next one loads.
 */
export function useServiceHours(workspaceId: string, range: DayRange, enabled = true) {
  return useQuery({
    queryKey: [...hoursKey(workspaceId), range.from, range.to],
    queryFn: () =>
      call(contracts['serviceHours.record'], { params: { workspaceId }, query: { ...range } }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: hoursKey(workspaceId) });
}

/** Log your own hours. */
export function useLogHours(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: LogBody) =>
      call(contracts['serviceHours.log'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** An owner's or admin's decisions on someone's entry: approve, decline with a reason, undo. */
export function useDecisions(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  const params = (entryId: string) => ({ workspaceId, entryId });
  return {
    approve: useMutation({
      mutationFn: (entryId: string) =>
        call(contracts['serviceHours.approve'], { params: params(entryId) }),
      onSettled: refresh,
    }),
    decline: useMutation({
      mutationFn: (asked: { entryId: string; reason: string | null }) =>
        call(contracts['serviceHours.decline'], {
          params: params(asked.entryId),
          body: { reason: asked.reason },
        }),
      onSettled: refresh,
    }),
    undo: useMutation({
      mutationFn: (entryId: string) =>
        call(contracts['serviceHours.undo'], { params: params(entryId) }),
      onSettled: refresh,
    }),
  };
}

/** Withdraw your own entry while it waits (or, for a keeper, one you logged). */
export function useWithdraw(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (entryId: string) =>
      call(contracts['serviceHours.withdraw'], { params: { workspaceId, entryId } }),
    onSettled: refresh,
  });
}

/**
 * Set the workspace's service hours goal, in whole hours, or clear it with
 * null: an owner's or admin's. Every range read so far is read again, as
 * each carries the goal.
 */
export function useSetGoal(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (hours: number | null) =>
      call(contracts['serviceHours.goal'], { params: { workspaceId }, body: { hours } }),
    onSuccess: refresh,
  });
}
