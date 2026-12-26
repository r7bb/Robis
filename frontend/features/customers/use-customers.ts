'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type Customer = ResponseOf<(typeof contracts)['customers.list']>['customers'][number];

/**
 * The workspace's customers, the key the issue page's Requested by shares,
 * made stale by any issue change (`realtime-events.ts`).
 */
export const customersKey = (workspaceId: string) => ['customers', workspaceId] as const;

/** The workspace's customers, by name, each with how many issues they asked for. */
export function useCustomers(workspaceId: string) {
  return useQuery({
    queryKey: customersKey(workspaceId),
    queryFn: () => call(contracts['customers.list'], { params: { workspaceId } }),
  });
}

/** What one customer asked for, under the list's key so the same changes refresh it. */
export function useCustomerRequests(workspaceId: string, customerId: string) {
  return useQuery({
    queryKey: [...customersKey(workspaceId), customerId, 'requests'],
    queryFn: () => call(contracts['customers.requests'], { params: { workspaceId, customerId } }),
  });
}
