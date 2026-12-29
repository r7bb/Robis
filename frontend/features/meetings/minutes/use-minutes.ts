'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';

export type MinutesAnswer = ResponseOf<(typeof contracts)['minutes.get']>;
export type Minutes = NonNullable<MinutesAnswer['minutes']>;
export type ListedMinutes = ResponseOf<(typeof contracts)['minutes.list']>['minutes'][number];

/**
 * A meeting's minutes (O5), under keys the realtime `minutes.changed`
 * makes stale (`lib/realtime-events.ts`): drafted, submitted or approved
 * anywhere, every open page reads them again.
 */
const minutesKey = (workspaceId: string, meetingId: string) =>
  ['minutes', workspaceId, 'meeting', meetingId] as const;
const listKey = (workspaceId: string) => ['minutes', workspaceId, 'list'] as const;

export function useMinutes(workspaceId: string, meetingId: string) {
  return useQuery({
    queryKey: minutesKey(workspaceId, meetingId),
    queryFn: () => call(contracts['minutes.get'], { params: { workspaceId, meetingId } }),
  });
}

/** The workspace's minutes, for a motion to approve or correct them. */
export function useMinutesList(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: listKey(workspaceId),
    queryFn: () => call(contracts['minutes.list'], { params: { workspaceId } }),
    enabled,
  });
}

/** Draft or submit: the answer is the minutes as they now stand, put straight in the cache. */
export function useMinutesStep(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (step: { kind: 'draft' } | { kind: 'submit'; minutesId: string }) =>
      step.kind === 'draft'
        ? call(contracts['minutes.draft'], { params: { workspaceId, meetingId } })
        : call(contracts['minutes.submit'], {
            params: { workspaceId, minutesId: step.minutesId },
          }),
    onSuccess: async (answer) => {
      queryClient.setQueryData(minutesKey(workspaceId, meetingId), answer);
      await queryClient.invalidateQueries({ queryKey: listKey(workspaceId) });
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
    },
  });
}
