'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import { type BoardBlocks, boardBlocks, NO_BLOCKS } from './board-blocks.ts';

/** The board's blocked work: what still waits, on what, and what holds others up. */
export function useBlocked(workspaceId: string, projectId: string): BoardBlocks {
  const blocked = useQuery({
    queryKey: ['project-blocked', workspaceId, projectId],
    queryFn: () => call(contracts['projects.blocked'], { params: { workspaceId, projectId } }),
    staleTime: 30_000,
  });
  const data = blocked.data;
  return useMemo(() => (data ? boardBlocks(data.issueIds, data.links) : NO_BLOCKS), [data]);
}
