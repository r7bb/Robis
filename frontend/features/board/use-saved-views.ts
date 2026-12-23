'use client';

import { contracts } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/** A board's saved views, read once for the picker and the palette both. */
export function useSavedViews(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  const key = ['views', workspaceId, projectId];
  const views = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['savedViews.list'], { params: { workspaceId, projectId } }),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  return { views: views.data?.views ?? [], refresh };
}
