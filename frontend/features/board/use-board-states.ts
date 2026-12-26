'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type BoardState = ResponseOf<(typeof contracts)['boardStates.list']>['states'][number];

const NONE: readonly BoardState[] = [];

/** Made stale by any change to the board's own statuses (`realtime-events.ts`). */
export const boardStatesKey = (workspaceId: string, projectId: string) =>
  ['board-states', workspaceId, projectId] as const;

/**
 * A board's own statuses, by category and then their order; none while
 * they load or when the board has none, so it shows the usual five.
 */
export function useBoardStates(workspaceId: string, projectId: string | null | undefined) {
  const query = useQuery({
    queryKey: boardStatesKey(workspaceId, projectId ?? ''),
    queryFn: () =>
      call(contracts['boardStates.list'], { params: { workspaceId, projectId: projectId ?? '' } }),
    enabled: Boolean(projectId),
  });
  return { states: query.data?.states ?? NONE, query };
}
