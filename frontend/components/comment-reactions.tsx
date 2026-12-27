'use client';

import { contracts, type MessageReaction } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../lib/api.ts';
import { ReactionChips, ReactionPicker, type ReactionSummary } from './reactions.tsx';

type CommentAt = { workspaceId: string; issueId: string; commentId: string };

/** A reaction put on a comment or taken off; the thread refreshes from the event it sends, and here. */
function useCommentReaction({ workspaceId, issueId, commentId }: CommentAt) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reaction, on }: { reaction: MessageReaction; on: boolean }) =>
      call(contracts[on ? 'comments.react' : 'comments.unreact'], {
        params: { workspaceId, commentId, reaction },
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['comments', workspaceId, issueId] }),
  });
}

/** The quick reactions on a comment, under its words, each a toggle for whoever may comment. */
export function CommentReactions({
  reactions,
  canReact,
  ...at
}: CommentAt & { reactions: readonly ReactionSummary[]; canReact: boolean }) {
  const toggle = useCommentReaction(at);
  if (reactions.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      <ReactionChips
        reactions={reactions}
        canReact={canReact}
        pending={toggle.isPending}
        onToggle={(reaction, on) => toggle.mutate({ reaction, on })}
      />
    </div>
  );
}

/**
 * React, as a face among the comment's actions (UI review 2, finding D).
 * With a pointer it shows while the pointer is over the comment or focus
 * is in it (so Tab still finds it), and while its choices are open; on a
 * touch screen, with no hover, always.
 */
export function CommentReact(at: CommentAt) {
  const toggle = useCommentReaction(at);
  return (
    <ReactionPicker
      icon
      onPick={(reaction) => toggle.mutate({ reaction, on: true })}
      className="-my-1 flex h-7 w-7 items-center justify-center rounded-md text-faint transition-[opacity,color] duration-[var(--micro)] hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-expanded:text-content [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/comment:opacity-100 [@media(hover:hover)]:group-focus-within/comment:opacity-100 [@media(hover:hover)]:aria-expanded:opacity-100"
    />
  );
}
