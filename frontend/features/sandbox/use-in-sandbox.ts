'use client';

import { useQuery } from '@tanstack/react-query';
import { meQuery } from '../../lib/me-query.ts';

/**
 * Whether the signed-in account is a visitor's sandbox, from the same
 * account query every workspace page shares: false until it is known, so a
 * real account never loses a control while the page loads.
 */
export function useInSandbox(): boolean {
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });
  return Boolean(me.data?.user.sandboxUntil);
}
