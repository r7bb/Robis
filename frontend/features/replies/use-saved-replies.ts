'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

/** The saved replies' cache key, shared by the picker and Account. */
export const SAVED_REPLIES_KEY = ['saved-replies'] as const;

/** Your saved replies, by name. */
export function useSavedReplies() {
  return useQuery({
    queryKey: SAVED_REPLIES_KEY,
    queryFn: () => call(contracts['savedReplies.list']),
  });
}
