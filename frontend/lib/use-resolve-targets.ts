'use client';

import { contracts, type ResolveTargets, targetsFor } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from './api.ts';
import { workspaceQuery } from './workspace-query.ts';

const NONE: ResolveTargets = {};

/**
 * The resolve targets that hold: the workspace's, or with a board named,
 * that board's own when it sets any. None until what they come from has
 * loaded, so no card is marked by the wrong ones for that moment.
 */
export function useResolveTargets(workspaceId: string, projectId?: string): ResolveTargets {
  const workspace = useQuery(workspaceQuery(workspaceId));
  // The workspace's list of boards, which the sidebar asks for too.
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: projectId !== undefined,
  });
  const own = workspace.data?.workspace.resolveTargets;
  if (own === undefined) return NONE;
  if (projectId === undefined) return own;
  if (!projects.data) return NONE;
  const board = projects.data.projects.find((p) => p.id === projectId);
  return targetsFor(own, board?.resolveTargets);
}
