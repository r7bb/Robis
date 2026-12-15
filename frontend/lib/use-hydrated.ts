'use client';

import { useSyncExternalStore } from 'react';

const noSubscription = () => () => {};

/**
 * Whether the page has hydrated: false on the server and through hydration,
 * true from the render after. Content drawn only when true is a plain client
 * render, never compared with the server's, so it may read caches that
 * filled while the page was hydrating (see the board page).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
