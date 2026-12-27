'use client';

import { contracts, type DecisionSourceKind, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type DecisionSummary = ResponseOf<(typeof contracts)['decisions.list']>['decisions'][number];
export type DecisionDetail = ResponseOf<(typeof contracts)['decisions.get']>;

/** Every decisions query of a workspace starts here, so one change refreshes them all. */
export const decisionsKey = (workspaceId: string) => ['decisions', workspaceId] as const;

export function useDecisions(workspaceId: string, query: Record<string, string>) {
  return useQuery({
    queryKey: [...decisionsKey(workspaceId), 'list', query],
    queryFn: () => call(contracts['decisions.list'], { params: { workspaceId }, query }),
    placeholderData: (previous) => previous,
  });
}

export function useDecision(workspaceId: string, decisionId: string, enabled = true) {
  return useQuery({
    queryKey: [...decisionsKey(workspaceId), 'one', decisionId],
    queryFn: () => call(contracts['decisions.get'], { params: { workspaceId, decisionId } }),
    enabled: enabled && decisionId !== '',
  });
}

/** The decisions that name an issue, document, meeting or thread as a source. */
export function useLinkedDecisions(workspaceId: string, kind: DecisionSourceKind, refId: string) {
  return useQuery({
    queryKey: [...decisionsKey(workspaceId), 'linked', kind, refId],
    queryFn: () =>
      call(contracts['decisions.linked'], { params: { workspaceId }, query: { kind, refId } }),
  });
}

/** A decision by its key, for a card where `DEC-12` is written; cached a while. */
export function decisionKeyQuery(workspaceId: string, key: string) {
  return {
    queryKey: [...decisionsKey(workspaceId), 'key', key.toUpperCase()],
    queryFn: () => call(contracts['decisions.byKey'], { params: { workspaceId, key } }),
    staleTime: 30_000,
    // A key with no decision behind it is an answer, not a fault to try again.
    retry: false,
  } as const;
}

/** Your decided decisions with a day to look again, across every workspace, for the home. */
export function useRevisitDecisions() {
  return useQuery({
    queryKey: ['decisions', 'revisit'],
    queryFn: () => call(contracts['decisions.revisitMine']),
  });
}
