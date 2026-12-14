'use client';

import { contracts, type MessageReaction } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ReactionChips, ReactionPicker } from '../../components/reactions.tsx';
import { call } from '../../lib/api.ts';
import type { ChatMessage } from './types.ts';

/** Adding or taking off a reaction on any message; the room refreshes from the event it sends, and here. */
export function useReactTo(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      message,
      reaction,
      on,
    }: {
      message: ChatMessage;
      reaction: MessageReaction;
      on: boolean;
    }) =>
      call(contracts[on ? 'messages.react' : 'messages.unreact'], {
        params: { workspaceId, messageId: message.id, reaction },
      }),
    onSettled: (_answer, _error, { message }) =>
      queryClient.invalidateQueries({ queryKey: ['messages', workspaceId, message.channelId] }),
  });
}

/** Adding or taking off a reaction on this message. */
function useToggleReaction(workspaceId: string, message: ChatMessage) {
  const react = useReactTo(workspaceId);
  return {
    isPending: react.isPending,
    mutate: ({ reaction, on }: { reaction: MessageReaction; on: boolean }) =>
      react.mutate({ message, reaction, on }),
  };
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
