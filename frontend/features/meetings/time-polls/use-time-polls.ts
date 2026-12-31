'use client';

import { type BodyOf, contracts, type ResponseOf, type TimePollAnswer } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';

export type TimePoll = ResponseOf<(typeof contracts)['timePolls.list']>['polls'][number];
export type NewTimePoll = BodyOf<(typeof contracts)['timePolls.create']>;

/**
 * "Find a time" polls, under the meetings key, so a meeting scheduled from
 * one (and the realtime `meeting.changed` it sends) reads them again.
 */
const pollsKey = (workspaceId: string) => ['meetings', workspaceId, 'time-polls'] as const;

export function useTimePolls(workspaceId: string) {
  return useQuery({
    queryKey: pollsKey(workspaceId),
    queryFn: () => call(contracts['timePolls.list'], { params: { workspaceId } }),
    // Others answer without a live event: a slow poll keeps the tallies near.
    refetchInterval: 60_000,
  });
}

/** After any change, the polls and the meetings, which a schedule adds to. */
function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['meetings', workspaceId] });
}

export function useCreateTimePoll(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: NewTimePoll) =>
      call(contracts['timePolls.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

export function useAnswerTimePoll(workspaceId: string, pollId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (one: { optionId: string; answer: TimePollAnswer }) =>
      call(contracts['timePolls.answer'], {
        params: { workspaceId, pollId },
        body: { answers: [one] },
      }),
    onSettled: refresh,
  });
}

/** Schedule at one time, close or delete: what the maker or an admin does to a poll. */
export function useManageTimePoll(workspaceId: string, pollId: string) {
  const refresh = useRefresh(workspaceId);
  const params = { workspaceId, pollId };
  return useMutation({
    mutationFn: (change: { kind: 'schedule'; optionId: string } | { kind: 'close' | 'delete' }) => {
      if (change.kind === 'schedule') {
        return call(contracts['timePolls.schedule'], {
          params,
          body: { optionId: change.optionId },
        });
      }
      return change.kind === 'close'
        ? call(contracts['timePolls.close'], { params })
        : call(contracts['timePolls.delete'], { params });
    },
    onSuccess: refresh,
  });
}
