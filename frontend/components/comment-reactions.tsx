'use client';

import { contracts, type MessageReaction } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../lib/api.ts';
import { ReactionChips, ReactionPicker, type ReactionSummary } from './reactions.tsx';

/**
 * The quick reactions on a comment, each a toggle, and React to add one,
 * for whoever may comment. The thread refreshes from the event a change
 * sends, and here.
 */
export function CommentReactions({
  workspaceId,
  issueId,
  commentId,
  reactions,
  canReact,
}: {
  workspaceId: string;
  issueId: string;
  commentId: string;
  reactions: readonly ReactionSummary[];
  canReact: boolean;
}) {
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: ({ reaction, on }: { reaction: MessageReaction; on: boolean }) =>
      call(contracts[on ? 'comments.react' : 'comments.unreact'], {
        params: { workspaceId, commentId, reaction },
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['comments', workspaceId, issueId] }),
  });
  if (reactions.length === 0 && !canReact) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      <ReactionChips
        reactions={reactions}
        canReact={canReact}
        pending={toggle.isPending}
        onToggle={(reaction, on) => toggle.mutate({ reaction, on })}
      />
      {canReact ? (
        <ReactionPicker
          onPick={(reaction) => toggle.mutate({ reaction, on: true })}
          className="mt-1 rounded-full border border-transparent px-2 py-0.5 text-xs text-faint transition-colors hover:border-line hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        />
      ) : null}
    </div>
  );
}
