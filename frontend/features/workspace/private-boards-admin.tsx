'use client';

import { LockSimpleIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useId } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { translatePlural } from '../../lib/i18n/translate.ts';
import { boardHref } from '../../lib/links.ts';

/**
 * For admins: the workspace's private boards, by name only, with how many
 * people are on each. An admin reads none of them without adding
 * themselves, and adding themselves is shown to the board's people.
 */
export function PrivateBoardsAdmin({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const heading = useId();
  const queryClient = useQueryClient();
  const key = ['private-boards', workspaceId];
  const boards = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['privateBoards.list'], { params: { workspaceId } }),
  });
  const join = useMutation({
    mutationFn: (projectId: string) =>
      call(contracts['privateBoards.join'], { params: { workspaceId, projectId } }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
      ]),
  });
  const rows = boards.data?.boards ?? [];

  return (
    <section aria-labelledby={heading} className="rounded-lg border border-line bg-raised p-4">
      <h2 id={heading} className="text-sm font-medium text-content">
        {t('privateBoards.title')}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {rows.length === 0 && boards.isSuccess ? t('privateBoards.none') : t('privateBoards.lead')}
      </p>
      {boards.isError ? (
        <div className="mt-2">
          <InlineError>{t('privateBoards.failed')}</InlineError>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <ul className="mt-3 divide-y divide-line/60">
          {rows.map((board) => (
            <li
              key={board.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <LockSimpleIcon aria-hidden size={14} className="shrink-0 text-faint" />
                <div className="min-w-0">
                  {board.joined ? (
                    <Link
                      href={boardHref(workspaceId, board.id)}
                      className="block truncate rounded text-sm text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                    >
                      {board.name}
                    </Link>
                  ) : (
                    <p className="truncate text-sm text-content">{board.name}</p>
                  )}
                  <p className="text-xs text-faint">
                    {translatePlural(locale, 'privateBoards.people', board.people)}
                  </p>
                </div>
              </div>
              {board.joined ? (
                <span className="text-xs text-faint">{t('privateBoards.joined')}</span>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={join.isPending && join.variables === board.id}
                  aria-label={t('privateBoards.joinNamed', { name: board.name })}
                  onClick={() => join.mutate(board.id)}
                >
                  {t('privateBoards.join')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {rows.some((board) => !board.joined) ? (
        <p className="mt-2 text-xs text-faint">{t('privateBoards.joinNote')}</p>
      ) : null}
      {join.error ? (
        <div className="mt-2">
          <InlineError>
            {join.error instanceof ApiError ? join.error.message : t('privateBoards.failed')}
          </InlineError>
        </div>
      ) : null}
    </section>
  );
}
