'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { BOARD_WATCHES_KEY, watchedIn } from '../../lib/watched-boards.ts';

/** Your list of watched boards, in every workspace you are in. */
export function useBoardWatches() {
  return useQuery({
    queryKey: BOARD_WATCHES_KEY,
    queryFn: () => call(contracts['boardWatches.list']),
  });
}

/** The ids of the boards you watch in this workspace. */
export function useWatchedBoards(workspaceId: string): ReadonlySet<string> {
  return watchedIn(useBoardWatches().data?.boards, workspaceId);
}
