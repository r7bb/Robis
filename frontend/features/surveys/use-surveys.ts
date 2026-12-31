'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type SurveySummary = ResponseOf<(typeof contracts)['surveys.list']>['surveys'][number];
export type SurveyPage = ResponseOf<(typeof contracts)['surveys.get']>['survey'];
type CreateBody = BodyOf<(typeof contracts)['surveys.create']>;
type AnswerBody = BodyOf<(typeof contracts)['surveys.answer']>;

/**
 * Every survey query of a workspace sits under one key, which the realtime
 * `surveys.changed` makes stale, so an open list or survey page reads
 * again when anyone opens, answers, reminds or closes one.
 */
const workspaceKey = (workspaceId: string) => ['surveys', workspaceId] as const;

/** Your day's surveys to answer, across every workspace. */
const MINE_KEY = ['my-surveys'] as const;

/** Surveys come seldom, and the realtime event reads them again besides. */
const MINE_STALE_MS = 5 * 60_000;

export function useSurveys(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...workspaceKey(workspaceId), 'list'],
    queryFn: () => call(contracts['surveys.list'], { params: { workspaceId } }),
    enabled,
  });
}

const oneKey = (workspaceId: string, surveyId: string) =>
  [...workspaceKey(workspaceId), 'one', surveyId] as const;

export function useSurvey(workspaceId: string, surveyId: string) {
  return useQuery({
    queryKey: oneKey(workspaceId, surveyId),
    queryFn: () => call(contracts['surveys.get'], { params: { workspaceId, surveyId } }),
    retry: false,
  });
}

/** Open a survey; the list and Your day read again after. */
export function useCreateSurvey(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateBody) =>
      call(contracts['surveys.create'], { params: { workspaceId }, body }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceKey(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: MINE_KEY }),
      ]);
    },
  });
}

type Action = { kind: 'answer'; body: AnswerBody } | { kind: 'remind' | 'close' };

function send(workspaceId: string, surveyId: string, action: Action) {
  const params = { workspaceId, surveyId };
  switch (action.kind) {
    case 'answer':
      return call(contracts['surveys.answer'], { params, body: action.body });
    case 'remind':
      return call(contracts['surveys.remind'], { params, body: {} });
    case 'close':
      return call(contracts['surveys.close'], { params, body: {} });
  }
}

/** Answer, remind or close: the answer is the survey as it now stands. */
export function useSurveyAction(workspaceId: string, surveyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: Action) => send(workspaceId, surveyId, action),
    onSuccess: async (answer) => {
      queryClient.setQueryData(oneKey(workspaceId, surveyId), answer);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...workspaceKey(workspaceId), 'list'] }),
        queryClient.invalidateQueries({ queryKey: MINE_KEY }),
      ]);
    },
  });
}

export function useMySurveys(enabled: boolean) {
  return useQuery({
    queryKey: MINE_KEY,
    queryFn: () => call(contracts['surveys.mine']),
    staleTime: MINE_STALE_MS,
    enabled,
  });
}
