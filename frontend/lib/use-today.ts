'use client';

import { useSyncExternalStore } from 'react';
import { localToday } from './due-date.ts';

const noSubscription = () => () => {};

/**
 * Today on this device's calendar, as `YYYY-MM-DD`, or null on the server
 * and on the first paint: the server cannot know the visitor's day, and
 * read in render it would disagree with the page as sent (see use-time-zone).
 */
export function useToday(): string | null {
  return useSyncExternalStore(
    noSubscription,
    () => localToday(),
    () => null,
  );
}
