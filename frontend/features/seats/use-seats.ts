'use client';

import { contracts, type ResponseOf, type SeatOwnedKind } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { decisionsKey } from '../decisions/use-decisions.ts';

export type SeatSummary = ResponseOf<(typeof contracts)['seats.list']>['seats'][number];
export type SeatDetail = ResponseOf<(typeof contracts)['seats.get']>;

/** Every seats query of a workspace starts here, so one change refreshes them all. */
export const seatsKey = (workspaceId: string) => ['seats', workspaceId] as const;

/** The workspace's seats, each with today's holder. */
export function useSeats(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: [...seatsKey(workspaceId), 'list'],
    queryFn: () => call(contracts['seats.list'], { params: { workspaceId } }),
    enabled,
  });
}

/** One seat: its terms, binder and what it owns that the reader may read. */
export function useSeat(workspaceId: string, seatId: string) {
  return useQuery({
    queryKey: [...seatsKey(workspaceId), 'one', seatId],
    queryFn: () => call(contracts['seats.get'], { params: { workspaceId, seatId } }),
  });
}

/** The keys an item's page reads itself under, to read again once its seat changes. */
function itemKeys(workspaceId: string, kind: SeatOwnedKind, id: string) {
  if (kind === 'issue') return [['issue', workspaceId, id]];
  if (kind === 'decision') return [decisionsKey(workspaceId)];
  return [['document', workspaceId, id]];
}

/**
 * Give an issue, decision or document to a seat, or take it back with
 * null; the item's page and the seats read again.
 */
export function useSetSeatOwner(workspaceId: string, kind: SeatOwnedKind, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (seatId: string | null) =>
      call(contracts['seats.setOwner'], { params: { workspaceId }, body: { kind, id, seatId } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: seatsKey(workspaceId) }),
        ...itemKeys(workspaceId, kind, id).map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ]);
    },
  });
}

/** Move a seat one place up or down the list; every seats query reads again. */
export function useMoveSeat(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ seatId, direction }: { seatId: string; direction: 'up' | 'down' }) =>
      call(contracts['seats.move'], { params: { workspaceId, seatId }, body: { direction } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: seatsKey(workspaceId) });
    },
  });
}
