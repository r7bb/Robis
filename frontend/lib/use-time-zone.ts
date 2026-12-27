'use client';

import { useSyncExternalStore } from 'react';

const noSubscription = () => () => {};
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * This device's time zone, read when it is needed (in a query, never in
 * render): what a request sends so the server reads days on the same clock.
 */
export const deviceTimeZone = deviceZone;

/** The zone the server draws in: it cannot know the visitor's. */
const SERVER_ZONE = 'UTC';

/**
 * This device's time zone, for a page that writes times or days. Read in
 * render it disagreed with the page as sent (drawn in UTC on the server),
 * so React threw the page away and drew it again (#418). Here the first
 * draw uses the server's zone and the next uses the device's.
 */
export function useTimeZone(): string {
  return useSyncExternalStore(noSubscription, deviceZone, () => SERVER_ZONE);
}
