'use client';

import { contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** File a copy of the issue as new work, then open it. */
export function useDuplicateIssue(workspaceId: string, issueId: string) {
  const router = useRouter();
  return useMutation({
    mutationFn: () => call(contracts['issues.duplicate'], { params: { workspaceId, issueId } }),
    onSuccess: ({ issue }) => router.push(`/workspaces/${workspaceId}/issues/${issue.id}`),
  });
}

/**
 * Duplicate, beside the issue's other actions, for whoever may change the
 * board's issues: a copy with the same words, priority, labels, estimate
 * and parent, in Todo, opened once filed.
 */
export function DuplicateIssue({
  workspaceId,
  issueId,
  allowed,
}: {
  workspaceId: string;
  issueId: string;
  /** Whether this person may change the board's issues; nothing is offered otherwise. */
  allowed: boolean;
}) {
  const { t } = useT();
  const duplicate = useDuplicateIssue(workspaceId, issueId);
  if (!allowed) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => duplicate.mutate()}
        disabled={duplicate.isPending}
        title={t('issue.duplicateTitle')}
        className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60"
      >
        {duplicate.isPending ? t('issue.duplicating') : t('issue.duplicate')}
      </button>
      {duplicate.isError ? (
        <span role="alert" className="text-xs text-danger-soft">
          {(duplicate.error as Error).message}
        </span>
      ) : null}
    </>
  );
}
