'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useOnIssueKey } from './use-issue-keys.ts';

/**
 * Watch an issue to hear of each new comment on it, as its filer and
 * assignee do, or stop. Yours alone. Kept under the issue's own key, so it
 * refreshes with the issue.
 */
export function WatchIssue({ workspaceId, issueId }: { workspaceId: string; issueId: string }) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const key = ['issue', workspaceId, issueId, 'watching'] as const;
  const state = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['issues.watching'], { params: { workspaceId, issueId } }),
  });
  const watching = state.data?.watching ?? false;
  const toggle = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'issues.watch' : 'issues.unwatch'], {
        params: { workspaceId, issueId },
      }),
    onSuccess: (answer) => queryClient.setQueryData(key, answer),
  });
  useOnIssueKey('watch', () => {
    if (state.isSuccess && !toggle.isPending) toggle.mutate(!watching);
  });
  return (
    <>
      <button
        type="button"
        aria-pressed={watching}
        disabled={!state.isSuccess || toggle.isPending}
        onClick={() => toggle.mutate(!watching)}
        title={watching ? t('issue.watchingTitle') : t('issue.watchTitle')}
        className={`rounded px-2 py-1 text-xs transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60 ${
          watching ? 'text-accent-soft' : 'text-muted hover:text-content'
        }`}
      >
        {watching ? t('issue.watching') : t('issue.watch')}
      </button>
      {toggle.isError ? (
        <span role="alert" className="text-xs text-danger-soft">
          {(toggle.error as Error).message}
        </span>
      ) : null}
    </>
  );
}
