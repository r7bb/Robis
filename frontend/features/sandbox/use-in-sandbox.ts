'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/**
 * Whether the signed-in account is a visitor's sandbox, from the same
 * account query every workspace page shares: false until it is known, so a
 * real account never loses a control while the page loads.
 */
export function useInSandbox(): boolean {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => call(contracts['auth.me']),
    retry: false,
  });
  return Boolean(me.data?.user.sandboxUntil);
}
