'use client';

import { contracts } from '@robis/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/** A past moment's board does not change; held a while so stepping back and forth reads it once. */
const PAST_STALE_MS = 5 * 60_000;
/** The days with changes move on as the board does; read again after a minute. */
const CHANGES_STALE_MS = 60_000;

/** The board at `at` (the address's moment, to the second), the last one kept on screen while the next loads. */
export function useRewindBoard(workspaceId: string, projectId: string, at: string) {
  return useQuery({
    queryKey: ['rewind', workspaceId, projectId, at],
    queryFn: () =>
      call(contracts['projects.rewind'], { params: { workspaceId, projectId }, query: { at } }),
    placeholderData: keepPreviousData,
    staleTime: PAST_STALE_MS,
  });
}

/** The board's days with changes over its life so far, for the timeline's ticks and steps. */
export function useRewindChanges(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: ['rewind-changes', workspaceId, projectId],
    queryFn: () =>
      call(contracts['projects.rewindChanges'], { params: { workspaceId, projectId }, query: {} }),
    staleTime: CHANGES_STALE_MS,
  });
}
