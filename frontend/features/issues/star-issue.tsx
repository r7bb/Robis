'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useOnIssueKey } from './use-issue-keys.ts';

/** The starred issues of whoever is signed in, here; shared with the sidebar's list. */
export function useStars(workspaceId: string) {
  return useQuery({
    queryKey: ['stars', workspaceId],
    queryFn: () => call(contracts['stars.list'], { params: { workspaceId } }),
  });
}

/**
 * Star an issue to keep it within reach in the sidebar, or unstar it. Yours
 * alone: nobody else sees what you starred.
 */
export function StarIssue({ workspaceId, issueId }: { workspaceId: string; issueId: string }) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const stars = useStars(workspaceId);
  const starred = stars.data?.stars.some((star) => star.issueId === issueId) ?? false;
  const toggle = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'stars.add' : 'stars.remove'], { params: { workspaceId, issueId } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['stars', workspaceId] }),
  });
  useOnIssueKey('star', () => {
    if (stars.isSuccess && !toggle.isPending) toggle.mutate(!starred);
  });
  return (
    <>
      <button
        type="button"
        aria-pressed={starred}
        disabled={!stars.isSuccess || toggle.isPending}
        onClick={() => toggle.mutate(!starred)}
        title={starred ? t('issue.starredTitle') : t('issue.starTitle')}
        className={`rounded px-2 py-1 text-xs transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60 ${
          starred ? 'text-accent-soft' : 'text-muted hover:text-content'
        }`}
      >
        {starred ? t('issue.starred') : t('issue.star')}
      </button>
      {toggle.isError ? (
        <span role="alert" className="text-xs text-danger-soft">
          {(toggle.error as Error).message}
        </span>
      ) : null}
    </>
  );
}
