'use client';

import { contracts, isClosed } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';

/**
 * Related to, on an issue: other issues that bear on this one without
 * either waiting, added by key (like REL-12). The link shows on both issues
 * and can be removed from either. A finished one is struck through.
 */
export function RelatedIssues({
  workspaceId,
  issueId,
  canEdit,
  ownKey,
}: {
  workspaceId: string;
  issueId: string;
  canEdit: boolean;
  /** This issue's key, so the box's hint names a key from the same board. */
  ownKey?: string;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const related = useQuery({
    queryKey: ['issue-related', workspaceId, issueId],
    queryFn: () => call(contracts['issues.related'], { params: { workspaceId, issueId } }),
  });
  const [typed, setTyped] = useState('');
  // The other issue's list changes too.
  const settle = () =>
    void queryClient.invalidateQueries({ queryKey: ['issue-related', workspaceId] });
  const add = useMutation({
    mutationFn: async (issueKey: string) => {
      const found = await call(contracts['issues.byKey'], {
        params: { workspaceId, key: issueKey },
      }).catch((error: unknown) => {
        // Only a missing key is named as one; anything else says what went wrong.
        if (error instanceof ApiError && error.status === 404) {
          throw new Error(t('issue.noIssueKey', { key: issueKey.toUpperCase() }));
        }
        throw error;
      });
      return call(contracts['issues.addRelated'], {
        params: { workspaceId, issueId },
        body: { otherId: found.issue.id },
      });
    },
    onSuccess: () => {
      setTyped('');
      settle();
    },
  });
  const remove = useMutation({
    mutationFn: (otherId: string) =>
      call(contracts['issues.removeRelated'], { params: { workspaceId, issueId, otherId } }),
    onSuccess: settle,
  });

  // A message belongs to the last thing tried, not to everything after it.
  const clearError = () => {
    add.reset();
    remove.reset();
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    clearError();
    if (typed.trim()) add.mutate(typed.trim());
  }

  const list = related.data?.related ?? [];
  const board = ownKey?.split('-')[0];
  return (
    <div className="space-y-1.5">
      {list.length > 0 ? (
        <ul className="space-y-1">
          {list.map((issue) => (
            <li key={issue.id} className="flex items-baseline gap-2 text-sm">
              <Link
                href={issueHref(workspaceId, issue.id)}
                className={`min-w-0 flex-1 truncate hover:underline ${isClosed(issue.status) ? 'text-faint line-through' : 'text-content'}`}
              >
                <span className="mr-1.5 font-mono text-xs text-faint">{issue.key}</span>
                {issue.title}
              </Link>
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    remove.mutate(issue.id);
                  }}
                  disabled={remove.isPending}
                  aria-label={t('issue.noLongerRelated', { key: issue.key })}
                  className="shrink-0 rounded px-1 text-xs text-faint hover:text-danger-soft disabled:opacity-50"
                >
                  {t('issue.remove')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-faint">{t('issue.nothingLinked')}</p>
      )}
      {canEdit ? (
        <form onSubmit={submit} className="flex gap-1.5">
          <input
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              if (add.isError) add.reset();
            }}
            placeholder={t('issue.keyLike', { key: `${board ?? 'REL'}-12` })}
            aria-label={t('issue.addRelated')}
            maxLength={24}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          />
          <button
            type="submit"
            disabled={!typed.trim() || add.isPending}
            className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content disabled:opacity-50"
          >
            {t('issue.add')}
          </button>
        </form>
      ) : null}
      {add.isError || remove.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {((add.error ?? remove.error) as Error).message}
        </p>
      ) : null}
    </div>
  );
}
