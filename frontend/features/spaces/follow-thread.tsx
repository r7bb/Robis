'use client';

import { BellIcon, BellRingingIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { threadKey } from './spaces-model.ts';

/**
 * Follow a thread: each new reply comes to your inbox. Whoever asked, and
 * whoever replies, follows already; pressed again, the replies stop, and
 * stay stopped after replying again. The thread re-reads after either, so
 * the button always says what is true.
 */
export function FollowThread({
  workspaceId,
  threadId,
  following,
}: {
  workspaceId: string;
  threadId: string;
  following: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const toggle = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'spaces.followThread' : 'spaces.unfollowThread'], {
        params: { workspaceId, threadId },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, threadId) }),
  });
  const Icon = following ? BellRingingIcon : BellIcon;
  return (
    <button
      type="button"
      aria-pressed={following}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate(!following)}
      title={following ? t('thread.followingTitle') : t('thread.followTitle')}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 ${following ? 'text-accent-soft' : 'text-muted hover:text-content'}`}
    >
      <Icon aria-hidden="true" weight={following ? 'fill' : 'regular'} className="h-3.5 w-3.5" />
      {following ? t('follow.following') : t('thread.follow')}
    </button>
  );
}
