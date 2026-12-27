'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/** How often an open charter asks who has agreed since: calm, and only while it is shown. */
const RECHECK_MS = 60_000;

const charterKey = (workspaceId: string, documentId: string) =>
  ['charter', workspaceId, documentId] as const;

/** Whether this document is the team charter, and where everyone stands with it. */
export function useCharter(workspaceId: string, documentId: string, enabled = true) {
  return useQuery({
    queryKey: charterKey(workspaceId, documentId),
    queryFn: () => call(contracts['charter.get'], { params: { workspaceId, documentId } }),
    enabled,
    staleTime: 30_000,
    refetchInterval: (query) => (query.state.data?.charter ? RECHECK_MS : false),
    refetchIntervalInBackground: false,
  });
}

/** Choose this document as the charter, or stop using it; the answer is the new state. */
export function useChooseCharter(workspaceId: string, documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (chosen: boolean) =>
      call(contracts[chosen ? 'charter.choose' : 'charter.clear'], {
        params: { workspaceId, documentId },
      }),
    onSuccess: async (state) => {
      queryClient.setQueryData(charterKey(workspaceId, documentId), state);
      // Another document may have been the charter until now.
      await queryClient.invalidateQueries({ queryKey: ['charter', workspaceId] });
    },
  });
}

/** Agree to the charter's words as they read on the page. */
export function useAgreeToCharter(workspaceId: string, documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (version: string) =>
      call(contracts['charter.agree'], { params: { workspaceId, documentId }, body: { version } }),
    onSuccess: (state) => queryClient.setQueryData(charterKey(workspaceId, documentId), state),
    onError: () => queryClient.invalidateQueries({ queryKey: charterKey(workspaceId, documentId) }),
  });
}
