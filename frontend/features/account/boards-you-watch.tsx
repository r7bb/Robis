'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { BOARD_WATCHES_KEY } from '../../lib/watched-boards.ts';
import { useBoardWatches } from '../board/use-watched-boards.ts';

/**
 * The boards you watch, in every workspace you are in, so a watch can be
 * seen and stopped here without visiting each board.
 */

export function BoardsYouWatch() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const list = useBoardWatches();
  const stop = useMutation({
    mutationFn: (board: { workspaceId: string; projectId: string }) =>
      call(contracts['projects.unwatch'], { params: board }),
    onSuccess: (_answer, board) => {
      queryClient.invalidateQueries({ queryKey: BOARD_WATCHES_KEY });
      queryClient.setQueryData(['project', board.workspaceId, board.projectId, 'watching'], {
        watching: false,
      });
    },
  });

  if (list.isPending) {
    return <div className="h-16 animate-pulse rounded-lg border border-line/70 bg-surface" />;
  }
  if (list.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('watching.loadFailed', { reason: (list.error as Error).message })}
      </p>
    );
  }
  const boards = list.data.boards;

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-content">{t('watching.title')}</h3>
      {boards.length === 0 ? (
        <p className="text-sm text-muted">{t('watching.none')}</p>
      ) : (
        <ul className="divide-y divide-line/60 overflow-hidden rounded-lg border border-line/70 bg-surface text-sm">
          {boards.map((board) => (
            <li key={board.projectId} className="flex items-center gap-3 px-4 py-3">
              <Link
                href={boardHref(board.workspaceId, board.projectId)}
                className="min-w-0 flex-1 truncate text-content hover:underline"
              >
                {board.name}
                <span className="ml-2 text-xs text-faint">
                  {t('watching.where', { key: board.key, workspace: board.workspaceName })}
                </span>
              </Link>
              <button
                type="button"
                disabled={stop.isPending}
                onClick={() =>
                  stop.mutate({ workspaceId: board.workspaceId, projectId: board.projectId })
                }
                aria-label={t('watching.stopLabel', { board: board.name })}
                className="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:text-content disabled:opacity-50"
              >
                {t('watching.stop')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {stop.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {(stop.error as Error).message}
        </p>
      ) : null}
    </div>
  );
}
