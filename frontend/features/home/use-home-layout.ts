'use client';

import { contracts, type HomeLayout, isDefaultHomeLayout, mergeHomeLayout } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

const HOME_LAYOUT_KEY = ['home-layout'] as const;
/** The arrangement changes when its owner changes it; another device's change shows within this. */
const STALE_MS = 5 * 60_000;

/**
 * This person's home arrangement, from their account, merged with the cards
 * the home knows: null until it has been read (so the server's page and the
 * first paint agree), and the usual home if it cannot be.
 */
export function useHomeLayout(enabled: boolean) {
  const query = useQuery({
    queryKey: HOME_LAYOUT_KEY,
    queryFn: () => call(contracts['homeLayout.get']),
    enabled,
    staleTime: STALE_MS,
  });
  const layout: HomeLayout | null = query.data
    ? mergeHomeLayout(query.data.widgets)
    : query.isError
      ? mergeHomeLayout(null)
      : null;
  return layout;
}

/**
 * Saves an arrangement: the default one is saved as none at all, so cards
 * added later still reach this person in their usual place.
 */
export function useSaveHomeLayout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (layout: HomeLayout) =>
      isDefaultHomeLayout(layout)
        ? call(contracts['homeLayout.reset'])
        : call(contracts['homeLayout.set'], { body: { widgets: [...layout] } }),
    onSuccess: (saved) => queryClient.setQueryData(HOME_LAYOUT_KEY, saved),
  });
}
