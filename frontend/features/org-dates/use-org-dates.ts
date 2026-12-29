'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type OrgDateView = ResponseOf<(typeof contracts)['orgDates.list']>['dates'][number];
export type OrgDateBody = BodyOf<(typeof contracts)['orgDates.create']>;
export type MyOrgDate = ResponseOf<(typeof contracts)['orgDates.mine']>['dates'][number];

/** A date someone else added shows on Your day within this long. */
const STALE_MS = 5 * 60_000;

/** Every dates query of a workspace starts here, so one change refreshes them all. */
const orgDatesKey = (workspaceId: string) => ['org-dates', workspaceId] as const;

/** The workspace's yearly dates, each with its next day and who holds its seat then. */
export function useOrgDates(workspaceId: string) {
  return useQuery({
    queryKey: orgDatesKey(workspaceId),
    queryFn: () => call(contracts['orgDates.list'], { params: { workspaceId } }),
  });
}

/** After a change: the list, the week on the calendar, and Your day read again. */
function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orgDatesKey(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: ['calendar-week', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['my-org-dates'] }),
    ]);
}

/** Add a date, or change one when `dateId` is given. */
export function useSaveOrgDate(workspaceId: string, dateId?: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: OrgDateBody) =>
      dateId
        ? call(contracts['orgDates.update'], { params: { workspaceId, dateId }, body })
        : call(contracts['orgDates.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** Archive a date: it lands on nobody's day from then on. */
export function useArchiveOrgDate(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (dateId: string) =>
      call(contracts['orgDates.archive'], { params: { workspaceId, dateId } }),
    onSuccess: refresh,
  });
}

/** The yearly dates on your day `day`, in every workspace you are in. */
export function useMyOrgDates(day: string | null) {
  return useQuery({
    queryKey: ['my-org-dates', day],
    queryFn: () => call(contracts['orgDates.mine'], { query: { on: day ?? '' } }),
    staleTime: STALE_MS,
    enabled: day !== null,
  });
}
