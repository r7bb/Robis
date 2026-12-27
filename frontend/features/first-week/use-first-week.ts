'use client';

import { contracts, type FirstWeekMark } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useLiveEvents } from '../workspace/live.tsx';
import { firstWeekKey, mayTickStep } from './first-week-model.ts';

/**
 * Your first week here, read again whenever something you did may have
 * ticked a step: your own issue or message, heard on the live connection,
 * or coming back to the tab (react-query's own refetch on focus).
 */
export function useFirstWeek(workspaceId: string, userId: string | null) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: firstWeekKey(workspaceId),
    queryFn: () => call(contracts['firstWeek.get'], { params: { workspaceId } }),
    enabled: userId !== null,
  });
  const listening = query.data?.shown === true;
  useLiveEvents((event) => {
    if (!listening || !userId || !mayTickStep(event, userId)) return;
    void client.invalidateQueries({ queryKey: firstWeekKey(workspaceId) });
  });
  return query;
}

/** Tell the server what nothing else records, and keep the list it answers with. */
export function useMarkFirstWeek(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (mark: FirstWeekMark) =>
      call(contracts['firstWeek.mark'], { params: { workspaceId }, body: { mark } }),
    onSuccess: (state) => client.setQueryData(firstWeekKey(workspaceId), state),
  });
}
