'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';

type RoundAnswer = ResponseOf<(typeof contracts)['documentConfirmations.get']>;
export type ConfirmRound = NonNullable<RoundAnswer['round']>;
type AskBody = BodyOf<(typeof contracts)['documentConfirmations.ask']>;

type Ids = { workspaceId: string; documentId: string };

/**
 * A document's round, under one key with the workspace, which the
 * realtime `document_confirmations.changed` reads again.
 */
const roundKey = ({ workspaceId, documentId }: Ids) =>
  ['document-confirmations', workspaceId, documentId] as const;

/** Your day's documents to confirm, across every workspace. */
const MY_CONFIRMS_KEY = ['my-document-confirmations'] as const;

export function useConfirmRound(ids: Ids, enabled: boolean) {
  return useQuery({
    queryKey: roundKey(ids),
    queryFn: () => call(contracts['documentConfirmations.get'], { params: ids }),
    enabled,
  });
}

type Action = { kind: 'ask'; body: AskBody } | { kind: 'again' | 'confirm' | 'remind' | 'close' };

function send(ids: Ids, action: Action) {
  switch (action.kind) {
    case 'ask':
      return call(contracts['documentConfirmations.ask'], { params: ids, body: action.body });
    case 'again':
      return call(contracts['documentConfirmations.again'], {
        params: ids,
        // The round keeps its due day.
        body: {},
      });
    case 'confirm':
      return call(contracts['documentConfirmations.confirm'], { params: ids, body: {} });
    case 'remind':
      return call(contracts['documentConfirmations.remind'], { params: ids, body: {} });
    case 'close':
      return call(contracts['documentConfirmations.close'], { params: ids, body: {} });
  }
}

/** Ask, ask again, confirm, remind or close: the answer is the round as it now stands. */
export function useConfirmAction(ids: Ids) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: Action) => send(ids, action),
    onSuccess: async (answer) => {
      queryClient.setQueryData(roundKey(ids), answer);
      await queryClient.invalidateQueries({ queryKey: MY_CONFIRMS_KEY });
    },
  });
}

/** The round as CSV, for whoever may manage it. */
export const fetchConfirmCsv = (ids: Ids) =>
  call(contracts['documentConfirmations.csv'], { params: ids });

export function useMyConfirms(enabled: boolean) {
  return useQuery({
    queryKey: MY_CONFIRMS_KEY,
    queryFn: () => call(contracts['documentConfirmations.mine']),
    // Asks come seldom, and the realtime event reads them again besides.
    staleTime: 5 * 60_000,
    enabled,
  });
}
