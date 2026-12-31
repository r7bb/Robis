'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import type { listQuery } from './risk-model.ts';

export type Risk = ResponseOf<(typeof contracts)['risks.list']>['risks'][number];
/** A risk as its own page reads it: with the issues that reduce it. */
export type RiskPage = ResponseOf<(typeof contracts)['risks.get']>['risk'];
type CreateBody = BodyOf<(typeof contracts)['risks.create']>;
type UpdateBody = BodyOf<(typeof contracts)['risks.update']>;

/**
 * Every risk query of a workspace sits under one key, which the realtime
 * `risks.changed` makes stale, so an open register or risk page reads
 * again when anyone changes one.
 */
const workspaceKey = (workspaceId: string) => ['risks', workspaceId] as const;

/** Your day's risks to review, across every workspace. */
const MY_REVIEWS_KEY = ['my-risk-reviews'] as const;

/** Reviews change seldom: asked again after a few minutes at most. */
const MY_REVIEWS_STALE_MS = 5 * 60_000;

export function useRisks(workspaceId: string, query: ReturnType<typeof listQuery>) {
  return useQuery({
    queryKey: [...workspaceKey(workspaceId), 'list', query],
    queryFn: () => call(contracts['risks.list'], { params: { workspaceId }, query }),
  });
}

export function useRisk(workspaceId: string, riskId: string) {
  return useQuery({
    queryKey: [...workspaceKey(workspaceId), 'one', riskId],
    queryFn: () => call(contracts['risks.get'], { params: { workspaceId, riskId } }),
    retry: false,
  });
}

type Save = { riskId: null; body: CreateBody } | { riskId: string; body: UpdateBody };

/** Add a risk, or change one; the register and Your day read again after. */
export function useSaveRisk(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (save: Save) =>
      save.riskId === null
        ? call(contracts['risks.create'], { params: { workspaceId }, body: save.body })
        : call(contracts['risks.update'], {
            params: { workspaceId, riskId: save.riskId },
            body: save.body,
          }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceKey(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: MY_REVIEWS_KEY }),
      ]);
    },
  });
}

export function useMyRiskReviews(today: string | null) {
  return useQuery({
    queryKey: [...MY_REVIEWS_KEY, today],
    queryFn: () => call(contracts['risks.reviewsMine'], { query: { on: today ?? '' } }),
    staleTime: MY_REVIEWS_STALE_MS,
    enabled: today !== null,
  });
}
