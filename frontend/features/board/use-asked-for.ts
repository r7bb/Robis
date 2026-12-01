'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

const NONE: ReadonlyMap<string, number> = new Map();

/** How many times each issue on the board was asked for again, through triage. */
export function useAskedFor(workspaceId: string, projectId: string): ReadonlyMap<string, number> {
  const askedFor = useQuery({
    queryKey: ['project-asked-for', workspaceId, projectId],
    queryFn: () => call(contracts['triage.askedFor'], { params: { workspaceId, projectId } }),
    staleTime: 60_000,
  });
  return askedFor.data ? new Map(askedFor.data.counts.map((c) => [c.issueId, c.count])) : NONE;
}
