'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { TOOL_BUTTON } from './board-classes.ts';

/**
 * Watch a board to hear of each issue that arrives on it, filed straight
 * onto it or accepted from its triage, or stop. Yours alone.
 */
export function WatchBoard({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const queryClient = useQueryClient();
  const key = ['project', workspaceId, projectId, 'watching'] as const;
  const state = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['projects.watching'], { params: { workspaceId, projectId } }),
  });
  const watching = state.data?.watching ?? false;
  const toggle = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'projects.watch' : 'projects.unwatch'], {
        params: { workspaceId, projectId },
      }),
    onSuccess: (answer) => queryClient.setQueryData(key, answer),
  });
  return (
    <>
      <button
        type="button"
        aria-pressed={watching}
        disabled={!state.isSuccess || toggle.isPending}
        onClick={() => toggle.mutate(!watching)}
        title={
          watching
            ? 'Watching: you hear of every new issue here'
            : 'Watch: hear of every new issue on this board'
        }
        className={`${TOOL_BUTTON} ${watching ? 'text-accent-soft' : ''}`}
      >
        {watching ? 'Watching' : 'Watch'}
      </button>
      {toggle.isError ? (
        <span role="alert" className="text-danger-soft">
          {(toggle.error as Error).message}
        </span>
      ) : null}
    </>
  );
}
