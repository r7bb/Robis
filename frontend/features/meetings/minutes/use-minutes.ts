'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';

type MinutesAnswer = ResponseOf<(typeof contracts)['minutes.get']>;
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

/** One of the chair's steps on a meeting's minutes. */
type MinutesStep =
  | { kind: 'draft' }
  | { kind: 'submit'; minutesId: string }
  | { kind: 'withdraw'; minutesId: string };

function sendStep(workspaceId: string, meetingId: string, step: MinutesStep) {
  if (step.kind === 'draft') {
    return call(contracts['minutes.draft'], { params: { workspaceId, meetingId } });
  }
  const contract =
    step.kind === 'submit' ? contracts['minutes.submit'] : contracts['minutes.withdraw'];
  return call(contract, { params: { workspaceId, minutesId: step.minutesId } });
}

/** Draft, submit or take back to draft: the answer is the minutes as they now stand, put straight in the cache. */
export function useMinutesStep(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (step: MinutesStep) => sendStep(workspaceId, meetingId, step),
    onSuccess: async (answer, step) => {
      queryClient.setQueryData(minutesKey(workspaceId, meetingId), answer);
      await queryClient.invalidateQueries({ queryKey: listKey(workspaceId) });
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
      if (step.kind !== 'draft' && answer.minutes) {
        // Submitted or taken back: the document turns read only, or editable again.
        await queryClient.invalidateQueries({
          queryKey: ['document', workspaceId, answer.minutes.document.id],
        });
      }
    },
  });
}
