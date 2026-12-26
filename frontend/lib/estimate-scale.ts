'use client';

import { contracts, type EstimateScale, estimateScaleOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { call } from './api.ts';

/**
 * How the board on show estimates (time, points or sizes), for whatever
 * draws its cards, rows and sums. The board's page provides it; anywhere
 * else, time.
 */
export const EstimateScaleContext = createContext<EstimateScale>('time');

/** The scale of the board this is drawn on. */
export function useEstimateScale(): EstimateScale {
  return useContext(EstimateScaleContext);
}

/**
 * A board's scale, from the workspace's list of boards (which the sidebar
 * asks for too, so it is usually answered already); time until it is known.
 */
export function useProjectEstimateScale(
  workspaceId: string,
  projectId: string | undefined,
): EstimateScale {
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: projectId !== undefined,
  });
  return estimateScaleOf(projects.data?.projects.find((p) => p.id === projectId)?.estimateScale);
}

/**
 * An issue's minutes as its board shows them: none on a board estimating
 * in points or sizes, where they are kept but out of sight.
 */
export function useShownMinutes(
  workspaceId: string,
  issue: { projectId: string; estimateMinutes: number | null } | undefined,
): number | null {
  const scale = useProjectEstimateScale(workspaceId, issue?.projectId);
  return scale === 'time' ? (issue?.estimateMinutes ?? null) : null;
}
