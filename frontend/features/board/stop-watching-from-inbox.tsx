'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { BOARD_WATCHES_KEY } from '../../lib/watched-boards.ts';

/**
 * Under a notice that a watched board has a new issue: stop watching that
 * board there and then, without opening it. Says so once done.
 */
export function StopWatchingFromInbox({
  workspaceId,
  projectId,
  boardName,
}: {
  workspaceId: string;
  projectId: string;
  boardName: string | undefined;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const stop = useMutation({
    mutationFn: () => call(contracts['projects.unwatch'], { params: { workspaceId, projectId } }),
    onSuccess: (answer) => {
      queryClient.setQueryData(['project', workspaceId, projectId, 'watching'], answer);
      void queryClient.invalidateQueries({ queryKey: BOARD_WATCHES_KEY });
    },
  });
  const board = boardName ?? t('entry.thisBoard');

  if (stop.isSuccess) {
    return (
      <p role="status" className="px-4 pb-2 text-xs text-faint">
        {t('entry.stoppedWatching', { board })}
      </p>
    );
  }
  return (
    <div className="px-4 pb-2">
      <button
        type="button"
        onClick={() => stop.mutate()}
        disabled={stop.isPending}
        className="rounded text-xs text-faint underline-offset-2 transition-colors hover:text-content hover:underline disabled:opacity-50"
      >
        {t('entry.stopWatching', { board })}
      </button>
      {stop.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {t('entry.stopWatchingFailed')}
        </p>
      ) : null}
    </div>
  );
}
