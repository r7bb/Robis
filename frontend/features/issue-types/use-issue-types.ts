'use client';

import { contracts, pickableTypes, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';

export type IssueType = ResponseOf<(typeof contracts)['issueTypes.list']>['types'][number];

const NONE: readonly IssueType[] = [];

/** Made stale by any change to the workspace's types (`realtime-events.ts`). */
export const issueTypesKey = (workspaceId: string) => ['issue-types', workspaceId] as const;

/** The workspace's issue types in their order, archived ones too; none while they load. */
export function useIssueTypes(workspaceId: string) {
  const query = useQuery({
    queryKey: issueTypesKey(workspaceId),
    queryFn: () => call(contracts['issueTypes.list'], { params: { workspaceId } }),
  });
  const types = query.data?.types ?? NONE;
  const byId = useMemo(() => new Map(types.map((type) => [type.id, type])), [types]);
  return { types, byId, query };
}

const NO_IDS: readonly string[] = [];

/**
 * The types a board uses, from the workspace's list of boards (which the
 * sidebar asks for too); none, meaning every type, until it is known.
 */
export function useBoardTypeIds(workspaceId: string, projectId: string | undefined) {
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: projectId !== undefined,
  });
  return projects.data?.projects.find((p) => p.id === projectId)?.typeIds ?? NO_IDS;
}

/** The types an issue on a board may be given, its own kept in the list. */
export function usePickableTypes(
  workspaceId: string,
  projectId: string | undefined,
  current: string | null = null,
) {
  const { types, byId } = useIssueTypes(workspaceId);
  const boardTypes = useBoardTypeIds(workspaceId, projectId);
  const pickable = useMemo(
    () => pickableTypes(types, boardTypes, current),
    [types, boardTypes, current],
  );
  return { pickable, byId };
}
