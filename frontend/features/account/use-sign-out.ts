'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { forgetThisDevice } from './push-device.tsx';

/**
 * Sign out, from the avatar's menu on Home or in a workspace: this device
 * stops getting pushes, the session ends, and what this device kept of the
 * account goes, then the sign-in page.
 */
export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      // While still signed in, so the server will take it (C3).
      await forgetThisDevice();
      await call(contracts['auth.logout']);
      // A shared or borrowed computer must not keep this account's cached
      // issues, queued edits or waiting images for the next person.
      await getSyncEngine().clearLocal();
    },
    onSuccess: () => {
      // Navigate before clearing: dropping the cache first makes a still
      // mounted page refetch `/auth/me`, get a 401, and bounce through its
      // unauthenticated redirect for no reason.
      router.replace('/login');
      queryClient.clear();
    },
  });
}
