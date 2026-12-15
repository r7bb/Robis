'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type WaitingProposal = ResponseOf<(typeof contracts)['proposals.mine']>['proposals'][number];

/** Kept with the other proposal queries, so answering one anywhere reads this again. */
export const PROPOSALS_MINE_KEY = ['proposals', 'mine'] as const;

/** Changes waiting for you to approve or decline, across your workspaces. */
export function useProposalsMine(enabled: boolean) {
  return useQuery({
    queryKey: PROPOSALS_MINE_KEY,
    queryFn: () => call(contracts['proposals.mine']),
    enabled,
    staleTime: 15_000,
  });
}
