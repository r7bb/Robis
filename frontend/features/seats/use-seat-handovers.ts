'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { seatsKey } from './use-seats.ts';

export type HandoverDetail = ResponseOf<(typeof contracts)['seatHandovers.get']>;

/** A handover's page, under its seat. */
export const handoverHref = (workspaceId: string, seatId: string, handoverId: string) =>
  `/workspaces/${workspaceId}/seats/${seatId}/handovers/${handoverId}`;

const handoverKey = (workspaceId: string, handoverId: string) =>
  [...seatsKey(workspaceId), 'handover', handoverId] as const;

/** One handover: its days, holders, checklist, letter and retrospective. */
export function useSeatHandover(workspaceId: string, seatId: string, handoverId: string) {
  return useQuery({
    queryKey: handoverKey(workspaceId, handoverId),
    queryFn: () =>
      call(contracts['seatHandovers.get'], { params: { workspaceId, seatId, handoverId } }),
  });
}

/**
 * A change to a handover: its answer is the handover as it now stands,
 * put straight in place, and the seat's page reads again.
 */
export function useHandoverChange<A>(
  workspaceId: string,
  handoverId: string,
  write: (asked: A) => Promise<HandoverDetail>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: async (detail) => {
      queryClient.setQueryData(handoverKey(workspaceId, handoverId), detail);
      await queryClient.invalidateQueries({ queryKey: seatsKey(workspaceId) });
    },
  });
}
