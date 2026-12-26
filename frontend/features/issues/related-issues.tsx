'use client';

import { contracts, isClosed } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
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
      }).catch(() => {
        throw new Error(`No issue ${issueKey.toUpperCase()} here.`);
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

  function submit(event: FormEvent) {
    event.preventDefault();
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
                  onClick={() => remove.mutate(issue.id)}
                  aria-label={`No longer related to ${issue.key}`}
                  className="shrink-0 rounded px-1 text-xs text-faint hover:text-danger-soft"
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-faint">Nothing linked yet.</p>
      )}
      {canEdit ? (
        <form onSubmit={submit} className="flex gap-1.5">
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={board ? `Key, like ${board}-12…` : 'Key, like REL-12…'}
            aria-label="Add a related issue, by key"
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
            Add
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
