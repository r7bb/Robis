'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import { awayOn } from '../../lib/time-off.ts';
import { usePeople } from '../../lib/use-people.ts';

const NONE: readonly string[] = [];

/** The query key the workspace is kept under, shared with every page that reads it. */
export const workspaceKey = (workspaceId: string) => ['workspace', workspaceId] as const;

/**
 * The workspace's days off, such as public holidays, in order: none until
 * they have loaded, so dates read as weekends-only for that moment.
 */
export function useWorkspaceDaysOff(workspaceId: string): readonly string[] {
  const workspace = useQuery({
    queryKey: workspaceKey(workspaceId),
    queryFn: () => call(contracts['workspaces.get'], { params: { workspaceId } }),
  });
  return workspace.data?.workspace.daysOff ?? NONE;
}

/** The names of the members away on a calendar day, in the order they joined. */
export function useAwayOn(
  workspaceId: string,
): (day: { year: number; month: number; day: number }) => string[] {
  const { list } = usePeople(workspaceId);
  return useMemo(
    () => (day) => {
      const pad = (n: number) => String(n).padStart(2, '0');
      return awayOn(list, `${day.year}-${pad(day.month)}-${pad(day.day)}`).map((m) => m.name);
    },
    [list],
  );
}
