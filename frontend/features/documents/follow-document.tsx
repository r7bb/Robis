'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Follow a document to hear of each new comment on it, or stop. Yours
 * alone. Whoever starts a document or comments on it follows already.
 */
export function FollowDocument({
  workspaceId,
  documentId,
}: {
  workspaceId: string;
  documentId: string;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const key = ['document', workspaceId, documentId, 'following'] as const;
  const state = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['documents.following'], { params: { workspaceId, documentId } }),
  });
  const following = state.data?.following ?? false;
  const toggle = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'documents.follow' : 'documents.unfollow'], {
        params: { workspaceId, documentId },
      }),
    onSuccess: (answer) => queryClient.setQueryData(key, answer),
  });
  return (
    <>
      <button
        type="button"
        data-doc-follow=""
        aria-pressed={following}
        disabled={!state.isSuccess || toggle.isPending}
        onClick={() => toggle.mutate(!following)}
        title={t(following ? 'doc.followingTitle' : 'doc.followTitle')}
        className={`rounded px-2 py-1 text-xs transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60 ${
          following ? 'text-accent-soft' : 'text-muted hover:text-content'
        }`}
      >
        {t(following ? 'doc.following' : 'doc.follow')}
      </button>
      {toggle.isError ? (
        <span role="alert" className="text-xs text-danger-soft">
          {(toggle.error as Error).message}
        </span>
      ) : null}
    </>
  );
}
