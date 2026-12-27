'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from './api.ts';

/**
 * The workspace's board keys, in capitals (RB, API), so only a real issue
 * key in what people write becomes a link to its issue. The same query, and
 * so the same cache entry, as the board list's own.
 */
export function useBoardPrefixes(workspaceId: string): ReadonlySet<string> {
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    staleTime: 60_000,
  });
  return useMemo(
    () => new Set((projects.data?.projects ?? []).map((project) => project.key.toUpperCase())),
    [projects.data],
  );
}
