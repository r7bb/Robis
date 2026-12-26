'use client';

import { contracts, newListItems } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * A list typed into the description ("- Book the room", "1. Send invites"),
 * made into sub-issues in one press: offered only while some of its items
 * are not sub-issues yet, and naming how many it will make.
 */
export function SubIssuesFromList({
  workspaceId,
  issueId,
  description,
  existingTitles,
}: {
  workspaceId: string;
  issueId: string;
  description: string | null;
  existingTitles: readonly string[];
}) {
  const queryClient = useQueryClient();
  const { t, plural } = useT();
  // Parsed when the description or the sub-issues change, not every render.
  const titles = useMemo(
    () => newListItems(description, existingTitles),
    [description, existingTitles],
  );
  const make = useMutation({
    mutationFn: () =>
      call(contracts['issues.subIssuesFromList'], {
        params: { workspaceId, issueId },
        body: { titles },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] }),
  });

  if (titles.length === 0) {
    return make.isSuccess ? (
      <p role="status" className="mt-2 text-xs text-faint">
        {t('issue.madeFromList', { count: make.data.created.length })}
      </p>
    ) : null;
  }
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => make.mutate()}
        disabled={make.isPending}
        className="rounded-md border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft disabled:opacity-50"
      >
        {make.isPending ? t('issue.making') : plural('issue.makeFromList', titles.length)}
      </button>
      {make.error ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {(make.error as Error).message}
        </p>
      ) : null}
    </div>
  );
}
