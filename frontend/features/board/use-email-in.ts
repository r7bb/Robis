'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type EmailInState = ResponseOf<(typeof contracts)['emailIn.get']>;

const inboxKey = (workspaceId: string, projectId: string) => ['email-in', workspaceId, projectId];

/** A board's email address and the workspace's domain, for its admins. */
export function useEmailIn(workspaceId: string, projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: inboxKey(workspaceId, projectId),
    queryFn: () => call(contracts['emailIn.get'], { params: { workspaceId, projectId } }),
    enabled,
  });
}

type Change = { kind: 'enable' } | { kind: 'disable' } | { kind: 'rotate' };

/**
 * One change to the address. The answer is the address as it now stands,
 * with the signing secret when one was just made: shown once, never again.
 */
export function useEmailInChange(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  const params = { workspaceId, projectId };
  return useMutation({
    mutationFn: async (change: Change): Promise<EmailInState & { secret: string | null }> => {
      switch (change.kind) {
        case 'enable':
          return call(contracts['emailIn.enable'], { params, body: {} });
        case 'disable':
          return {
            ...(await call(contracts['emailIn.disable'], { params, body: {} })),
            secret: null,
          };
        case 'rotate':
          return call(contracts['emailIn.rotate'], { params, body: {} });
      }
    },
    onSuccess: ({ inbox, domain }) =>
      queryClient.setQueryData(inboxKey(workspaceId, projectId), { inbox, domain }),
  });
}

/** The workspace's domain, for every board: every open panel reads it again. */
export function useEmailDomain(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (domain: string | null) =>
      call(contracts['emailIn.setDomain'], { params: { workspaceId }, body: { domain } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['email-in', workspaceId] }),
  });
}
