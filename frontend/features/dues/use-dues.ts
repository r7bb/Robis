'use client';

import { type BodyOf, contracts, type DuesMark, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type DuesList = ResponseOf<(typeof contracts)['dues.list']>;
export type DuesPeriod = DuesList['periods'][number];
export type DuesLine = ResponseOf<(typeof contracts)['dues.roster']>['roster'][number];
export type PeriodBody = BodyOf<(typeof contracts)['dues.create']>;

/** Every dues query of a workspace starts here, so one change refreshes them all. */
const duesKey = (workspaceId: string) => ['dues', workspaceId] as const;

/** The periods, with the reader's own marks, and whether they keep the record. */
export function useDues(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: [...duesKey(workspaceId), 'list'],
    queryFn: () => call(contracts['dues.list'], { params: { workspaceId } }),
    enabled,
  });
}

/** One period's roster, for whoever keeps the record. */
export function useRoster(workspaceId: string, periodId: string) {
  return useQuery({
    queryKey: [...duesKey(workspaceId), 'roster', periodId],
    queryFn: () => call(contracts['dues.roster'], { params: { workspaceId, periodId } }),
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: duesKey(workspaceId) });
}

/** Add a period, or change one. */
export function useSavePeriod(workspaceId: string, periodId?: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: PeriodBody) =>
      periodId
        ? call(contracts['dues.update'], { params: { workspaceId, periodId }, body })
        : call(contracts['dues.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** Archive a period: kept, read only. */
export function useArchivePeriod(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (periodId: string) =>
      call(contracts['dues.archive'], { params: { workspaceId, periodId } }),
    onSettled: refresh,
  });
}

/** Mark a member paid or waived, with a note if given, or undo their mark. */
export function useMarks(workspaceId: string, periodId: string) {
  const refresh = useRefresh(workspaceId);
  return {
    mark: useMutation({
      mutationFn: (asked: { memberId: string; status: DuesMark; note?: string | null }) =>
        call(contracts['dues.mark'], {
          params: { workspaceId, periodId, memberId: asked.memberId },
          body: { status: asked.status, note: asked.note ?? null },
        }),
      onSettled: refresh,
    }),
    unmark: useMutation({
      mutationFn: (memberId: string) =>
        call(contracts['dues.unmark'], { params: { workspaceId, periodId, memberId } }),
      onSettled: refresh,
    }),
  };
}
