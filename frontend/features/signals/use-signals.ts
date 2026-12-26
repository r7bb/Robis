'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, call } from '../../lib/api.ts';

export type SignalsAnswer = ResponseOf<(typeof contracts)['signals.list']>;
export type SignalTheme = SignalsAnswer['themes'][number];
export type Gathered = ResponseOf<(typeof contracts)['signals.link']>;

/**
 * The workspace's themes, under a key any issue change makes stale
 * (`realtime-events.ts`), as a request added or an issue retitled can move
 * them. `projectId` narrows them to one board.
 */
const signalsKey = (workspaceId: string) => ['signals', workspaceId] as const;

export function useSignals(workspaceId: string, projectId: string | null) {
  return useQuery({
    queryKey: [...signalsKey(workspaceId), projectId ?? 'all'],
    queryFn: () =>
      call(contracts['signals.list'], {
        params: { workspaceId },
        query: projectId ? { projectId } : {},
      }),
  });
}

/** The workspace's boards that take new issues, for the filter and for making one. */
export function useLiveBoards(workspaceId: string) {
  const boards = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  return (boards.data?.projects ?? []).filter((board) => !board.archived);
}

/** Thrown for a key that names no issue here, so the form can say which. */
export class NoSuchKey extends Error {
  constructor(readonly key: string) {
    super(key);
  }
}

/**
 * Gathering one theme: onto a new issue on a board, or onto one already
 * there by its key. Either way the themes, the customers and the issue's
 * own lists are read again.
 */
export function useGatherTheme(workspaceId: string, theme: SignalTheme) {
  const queryClient = useQueryClient();
  const issueIds = theme.issues.map((issue) => issue.id);
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: signalsKey(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: ['customers', workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ['issue-related', workspaceId] });
  };
  const create = useMutation({
    mutationFn: (input: { projectId: string; title: string }) =>
      call(contracts['signals.createIssue'], {
        params: { workspaceId },
        body: { ...input, issueIds },
      }),
    onSuccess: settle,
  });
  const link = useMutation({
    mutationFn: async (key: string) => {
      const found = await call(contracts['issues.byKey'], {
        params: { workspaceId, key },
      }).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) throw new NoSuchKey(key);
        throw error;
      });
      return call(contracts['signals.link'], {
        params: { workspaceId },
        body: { issueId: found.issue.id, issueIds },
      });
    },
    onSuccess: settle,
  });
  return { create, link };
}
