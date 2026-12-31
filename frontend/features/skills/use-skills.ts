'use client';

import { type BodyOf, contracts, type ResponseOf, type SkillLevel } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { withMyRating } from './skills-model.ts';

export type SkillsMatrix = ResponseOf<(typeof contracts)['skills.list']>;
export type MatrixSkill = SkillsMatrix['skills'][number];
export type MatrixPerson = SkillsMatrix['people'][number];
type SkillBody = BodyOf<(typeof contracts)['skills.create']>;

const matrixKey = (workspaceId: string) => ['skills', workspaceId] as const;

/**
 * The matrix, read again whenever `skills.changed` makes it stale, so an
 * open page follows ratings and changes to the list as they happen.
 */
export function useSkillsMatrix(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: matrixKey(workspaceId),
    queryFn: () => call(contracts['skills.list'], { params: { workspaceId } }),
    enabled,
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: matrixKey(workspaceId) });
}

/**
 * Rate yourself on a skill, or take your rating off with null. The page
 * shows the choice at once and puts it back if it could not be saved.
 */
export function useRateSkill(workspaceId: string) {
  const queryClient = useQueryClient();
  const key = matrixKey(workspaceId);
  return useMutation({
    mutationFn: ({ skillId, level }: { skillId: string; level: SkillLevel | null }) =>
      call(contracts['skills.rate'], { params: { workspaceId, skillId }, body: { level } }),
    onMutate: async ({ skillId, level }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<SkillsMatrix>(key);
      if (before) queryClient.setQueryData(key, withMyRating(before, skillId, level));
      return { before };
    },
    onError: (_error, _vars, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Add a skill, or change one when `skillId` is given. */
export function useSaveSkill(workspaceId: string, skillId?: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: SkillBody) =>
      skillId
        ? call(contracts['skills.update'], { params: { workspaceId, skillId }, body })
        : call(contracts['skills.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** Add several skills at once, as the board template does. */
export function useAddSkills(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (skills: SkillBody[]) =>
      call(contracts['skills.addMany'], { params: { workspaceId }, body: { skills } }),
    onSuccess: refresh,
  });
}

/** Take a skill off the list. */
export function useRemoveSkill(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (skillId: string) =>
      call(contracts['skills.remove'], { params: { workspaceId, skillId } }),
    onSuccess: refresh,
  });
}
