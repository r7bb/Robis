'use client';

import { contracts, type MessageReaction } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ReactionChips, ReactionPicker } from '../../components/reactions.tsx';
import { call } from '../../lib/api.ts';
import type { ChatMessage } from './types.ts';

/** Adding or taking off a reaction; the room refreshes from the event it sends, and here. */
function useToggleReaction(workspaceId: string, message: ChatMessage) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reaction, on }: { reaction: MessageReaction; on: boolean }) =>
      call(contracts[on ? 'messages.react' : 'messages.unreact'], {
        params: { workspaceId, messageId: message.id, reaction },
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['messages', workspaceId, message.channelId] }),
  });
}

/** What is on a message, each a toggle for you; nothing at all when there is none. */
export function MessageReactions({
  workspaceId,
  message,
  canReact,
}: {
  workspaceId: string;
  message: ChatMessage;
  canReact: boolean;
}) {
  const toggle = useToggleReaction(workspaceId, message);
  return (
    <ReactionChips
      reactions={message.reactions ?? []}
      canReact={canReact}
      pending={toggle.isPending}
      onToggle={(reaction, on) => toggle.mutate({ reaction, on })}
    />
  );
}

/** React, in a message's toolbar. */
export function ReactPicker({
  workspaceId,
  message,
}: {
  workspaceId: string;
  message: ChatMessage;
}) {
  const toggle = useToggleReaction(workspaceId, message);
  return <ReactionPicker onPick={(reaction) => toggle.mutate({ reaction, on: true })} />;
}
