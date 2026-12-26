'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { BOARD_WATCHES_KEY } from '../../lib/watched-boards.ts';
import { TOOL_BUTTON } from './board-classes.ts';

/**
 * Whether you watch a board, and a way to start or stop: to hear of each
 * issue that arrives on it, filed straight onto it or accepted from its
 * triage. Yours alone. The button and the palette share one answer.
 */
export function useBoardWatch(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  const key = ['project', workspaceId, projectId, 'watching'] as const;
  const state = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['projects.watching'], { params: { workspaceId, projectId } }),
  });
  const watching = state.data?.watching ?? false;
  const change = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'projects.watch' : 'projects.unwatch'], {
        params: { workspaceId, projectId },
      }),
    onSuccess: (answer) => {
      queryClient.setQueryData(key, answer);
      // The sidebar's marks and the account page's list follow at once.
      queryClient.invalidateQueries({ queryKey: BOARD_WATCHES_KEY });
    },
  });
  const ready = state.isSuccess && !change.isPending;
  const toggle = () => {
    if (ready) change.mutate(!watching);
  };
  return {
    watching,
    ready,
    error: change.isError ? (change.error as Error).message : null,
    toggle,
    /** For the palette: offered only once it is known whether you watch. */
    command: state.isSuccess ? { watching, toggle } : undefined,
  };
}

export function WatchBoard({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { watching, ready, error, toggle } = useBoardWatch(workspaceId, projectId);
  const { t } = useT();
  return (
    <>
      <button
        type="button"
        aria-pressed={watching}
        disabled={!ready}
        onClick={toggle}
        title={t(watching ? 'board.watchingTitle' : 'board.watchTitle')}
        className={`${TOOL_BUTTON} ${watching ? 'text-accent-soft' : ''}`}
      >
        {t(watching ? 'board.watching' : 'board.watch')}
      </button>
      {error ? (
        <span role="alert" className="text-danger-soft">
          {error}
        </span>
      ) : null}
    </>
  );
}
