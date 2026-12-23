'use client';

import { contracts } from '@robis/shared';
import { type InfiniteData, useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { type RoomPoll, withPoll } from './poll-model.ts';
import type { MessagePage } from './types.ts';

/**
 * Polls in a room: starting one, voting, and closing your own. Each answer
 * puts the poll's fresh copy in place at once, then the room reads itself
 * again; everyone else's room hears it through the usual realtime event.
 */

const messagesKey = (workspaceId: string, channelId: string) =>
  ['messages', workspaceId, channelId] as const;

export type NewPoll = {
  question: string;
  options: string[];
  multiple: boolean;
  closesAt: string | null;
};

/** Start a poll in this room; it arrives as a message. */
export function useStartPoll(workspaceId: string, channelId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (poll: NewPoll) =>
      call(contracts['roomPolls.create'], {
        params: { workspaceId, channelId: channelId as string },
        body: poll,
      }),
    onSuccess: () => {
      if (!channelId) return;
      queryClient.invalidateQueries({ queryKey: messagesKey(workspaceId, channelId) });
    },
  });
}

/** The fresh poll in place, then the room read again for whatever else moved. */
function useFreshPoll(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return (messageId: string, poll: RoomPoll) => {
    queryClient.setQueryData<InfiniteData<MessagePage>>(
      messagesKey(workspaceId, channelId),
      (data) => withPoll(data, messageId, poll),
    );
    queryClient.invalidateQueries({ queryKey: messagesKey(workspaceId, channelId) });
  };
}

/** Set your picks in a poll: they replace any you had, and none takes your vote back. */
export function useVote(workspaceId: string, channelId: string) {
  const fresh = useFreshPoll(workspaceId, channelId);
  return useMutation({
    mutationFn: ({ messageId, optionIds }: { messageId: string; optionIds: string[] }) =>
      call(contracts['roomPolls.vote'], {
        params: { workspaceId, messageId },
        body: { optionIds },
      }),
    onSuccess: (answer, { messageId }) => fresh(messageId, answer.poll),
  });
}

/** Close a poll you started. */
export function useClosePoll(workspaceId: string, channelId: string) {
  const fresh = useFreshPoll(workspaceId, channelId);
  return useMutation({
    mutationFn: (messageId: string) =>
      call(contracts['roomPolls.close'], { params: { workspaceId, messageId } }),
    onSuccess: (answer, messageId) => fresh(messageId, answer.poll),
  });
}
