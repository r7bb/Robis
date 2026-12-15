'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/** An ask waiting on you, as Needs you lists it. */
export type MyAsk = ResponseOf<(typeof contracts)['asks.mine']>['asks'][number];

/**
 * Asks waiting on you, across every workspace. Read again when one is made
 * or closed anywhere you are (`message.updated`) and when you are told of
 * one (`notification.created`): see `lib/realtime-events.ts`.
 */
const MINE_KEY = ['asks', 'mine'] as const;

export function useMyAsks(enabled: boolean) {
  return useQuery({
    queryKey: MINE_KEY,
    queryFn: () => call(contracts['asks.mine']),
    enabled,
    staleTime: 5_000,
  });
}

/** After an ask changes: its room, and every Needs you. */
function useRefresh() {
  const queryClient = useQueryClient();
  return (workspaceId: string, channelId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['messages', workspaceId, channelId] }),
      queryClient.invalidateQueries({ queryKey: ['asks'] }),
    ]);
}

/** Ask a message of someone, needed by a day or not. */
export function useAskMessage(workspaceId: string, channelId: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: { messageId: string; askedOfId: string; dueOn: string | null }) =>
      call(contracts['asks.create'], {
        params: { workspaceId, messageId: input.messageId },
        body: { askedOfId: input.askedOfId, dueOn: input.dueOn },
      }),
    onSuccess: () => refresh(workspaceId, channelId),
  });
}

/** Close an ask (answered, or resolved) or open it again, in whichever workspace it is. */
export function useCloseAsk() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: {
      workspaceId: string;
      askId: string;
      channelId: string;
      resolved: boolean;
    }) =>
      call(contracts['asks.update'], {
        params: { workspaceId: input.workspaceId, askId: input.askId },
        body: { resolved: input.resolved },
      }),
    onSuccess: (_data, input) => refresh(input.workspaceId, input.channelId),
  });
}
