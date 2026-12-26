'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';

export type Milestone = ResponseOf<(typeof contracts)['milestones.list']>['milestones'][number];

/** Made stale by any change to the board's milestones or its issues (`realtime-events.ts`). */
export const milestonesKey = (workspaceId: string, projectId: string) =>
  ['milestones', workspaceId, projectId] as const;

/** A board's milestones, in its order, each with how far along it is. */
export function useMilestones(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: milestonesKey(workspaceId, projectId),
    queryFn: () => call(contracts['milestones.list'], { params: { workspaceId, projectId } }),
  });
}

/** Each of the board's milestones' names by id, for the cards; empty while they load. */
export function useMilestoneNames(workspaceId: string, projectId: string) {
  const milestones = useMilestones(workspaceId, projectId);
  const list = milestones.data?.milestones;
  return useMemo(() => new Map((list ?? []).map((m) => [m.id, m.name])), [list]);
}
