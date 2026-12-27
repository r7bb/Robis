'use client';

import {
  contracts,
  DEFAULT_SIDEBAR_GROUPS,
  readSidebarGroups,
  type SidebarGroupsState,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { call } from '../../lib/api.ts';

const SIDEBAR_GROUPS_KEY = ['sidebar-groups'] as const;
/** The groups change when their owner changes them; another device's change shows within this. */
const STALE_MS = 5 * 60_000;

/**
 * This person's sidebar groups, from their account: every group shown and
 * folded until it is read, or if it cannot be. A change shows at once and
 * is saved behind it; a save that fails is read again from the account.
 */
export function useSidebarGroups() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SIDEBAR_GROUPS_KEY,
    queryFn: () => call(contracts['sidebarGroups.get']),
    staleTime: STALE_MS,
  });
  const state: SidebarGroupsState = query.data
    ? readSidebarGroups(query.data)
    : DEFAULT_SIDEBAR_GROUPS;
  const save = useMutation({
    mutationFn: (next: SidebarGroupsState) =>
      call(contracts['sidebarGroups.set'], {
        body: { open: [...next.open], hidden: [...next.hidden] },
      }),
    onError: () => queryClient.invalidateQueries({ queryKey: SIDEBAR_GROUPS_KEY }),
  });
  const { mutate } = save;
  const change = useCallback(
    (next: SidebarGroupsState) => {
      queryClient.setQueryData(SIDEBAR_GROUPS_KEY, {
        open: [...next.open],
        hidden: [...next.hidden],
      });
      mutate(next);
    },
    [queryClient, mutate],
  );
  return { state, change };
}
