'use client';

import { contracts, type ResponseOf, type RetroColumn } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type RetroDetail = ResponseOf<(typeof contracts)['retros.get']>;
export type RetroCard = RetroDetail['cards'][number];

/** A board's retrospectives; the realtime `retro.changed` makes it stale. */
export const boardRetrosKey = (workspaceId: string, projectId: string) =>
  ['retros', workspaceId, projectId] as const;

/** One retrospective; the realtime `retro.changed` makes it stale. */
export const retroKey = (workspaceId: string, retroId: string) =>
  ['retro', workspaceId, retroId] as const;

export function useBoardRetros(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: boardRetrosKey(workspaceId, projectId),
    queryFn: () => call(contracts['retros.list'], { params: { workspaceId, projectId } }),
    // An observer is refused: that is an answer, not a fault to try again.
    retry: false,
    staleTime: 30_000,
  });
}

export function useRetro(workspaceId: string, retroId: string) {
  return useQuery({
    queryKey: retroKey(workspaceId, retroId),
    queryFn: () => call(contracts['retros.get'], { params: { workspaceId, retroId } }),
    retry: false,
  });
}

/**
 * Every change to one retrospective answers with it as it stands, which
 * becomes the cache; the board's list is read again for its counts.
 */
export function useRetroActions(workspaceId: string, retroId: string, projectId: string) {
  const queryClient = useQueryClient();
  const settle = (detail: RetroDetail) => {
    queryClient.setQueryData(retroKey(workspaceId, retroId), detail);
    void queryClient.invalidateQueries({ queryKey: boardRetrosKey(workspaceId, projectId) });
  };
  const params = { workspaceId, retroId };
  const addCard = useMutation({
    mutationFn: (card: { column: RetroColumn; body: string }) =>
      call(contracts['retros.addCard'], { params, body: card }),
    onSuccess: settle,
  });
  const vote = useMutation({
    mutationFn: ({ cardId, voted }: { cardId: string; voted: boolean }) =>
      call(contracts['retros.vote'], { params: { ...params, cardId }, body: { voted } }),
    onSuccess: settle,
  });
  const makeIssue = useMutation({
    mutationFn: (cardId: string) =>
      call(contracts['retros.cardToIssue'], { params: { ...params, cardId } }),
    onSuccess: (detail) => {
      settle(detail);
      void queryClient.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] });
    },
  });
  const makeDecision = useMutation({
    mutationFn: (cardId: string) =>
      call(contracts['retros.cardToDecision'], { params: { ...params, cardId } }),
    onSuccess: (detail) => {
      settle(detail);
      void queryClient.invalidateQueries({ queryKey: ['decisions', workspaceId] });
    },
  });
  const close = useMutation({
    mutationFn: () => call(contracts['retros.close'], { params }),
    onSuccess: settle,
  });
  return { addCard, vote, makeIssue, makeDecision, close };
}

/** A retrospective's page. */
export const retroHref = (workspaceId: string, retroId: string) =>
  `/workspaces/${workspaceId}/retros/${retroId}`;
