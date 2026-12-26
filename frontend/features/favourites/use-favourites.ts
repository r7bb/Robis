'use client';

import { contracts, type FavouriteKind } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

const keyOf = (workspaceId: string) => ['favourites', workspaceId];

/** The favourites of whoever is signed in, here; shared by every toggle and the sidebar. */
export function useFavourites(workspaceId: string) {
  return useQuery({
    queryKey: keyOf(workspaceId),
    queryFn: () => call(contracts['favourites.list'], { params: { workspaceId } }),
  });
}

/** Keep a board, document or view as a favourite, or take it out. */
export function useToggleFavourite(workspaceId: string, kind: FavouriteKind, targetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'favourites.add' : 'favourites.remove'], {
        params: { workspaceId, kind, targetId },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keyOf(workspaceId) }),
  });
}

/** Put the favourites in a new order: every one, first to last. */
export function useReorderFavourites(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (favouriteIds: string[]) =>
      call(contracts['favourites.reorder'], { params: { workspaceId }, body: { favouriteIds } }),
    onSuccess: (data) => queryClient.setQueryData(keyOf(workspaceId), data),
    onError: () => queryClient.invalidateQueries({ queryKey: keyOf(workspaceId) }),
  });
}
