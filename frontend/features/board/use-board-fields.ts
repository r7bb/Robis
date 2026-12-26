'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type BoardField = ResponseOf<(typeof contracts)['boardFields.list']>['fields'][number];

const NONE: readonly BoardField[] = [];

/** Made stale by any change to the board's fields (`realtime-events.ts`). */
export const boardFieldsKey = (workspaceId: string, projectId: string) =>
  ['board-fields', workspaceId, projectId] as const;

/** A board's own fields in their order; none while they load or when it has none. */
export function useBoardFields(workspaceId: string, projectId: string | null | undefined) {
  const query = useQuery({
    queryKey: boardFieldsKey(workspaceId, projectId ?? ''),
    queryFn: () =>
      call(contracts['boardFields.list'], { params: { workspaceId, projectId: projectId ?? '' } }),
    enabled: Boolean(projectId),
  });
  return { fields: query.data?.fields ?? NONE, query };
}
