'use client';

import { useRef } from 'react';

/**
 * Which items of a live list arrived while it was open, so they can slide
 * in (`[data-arrived]` in globals.css) while what was already there stays
 * still. Only items that turn up on the list's newest end count: older ones
 * paged in at the far end are not news.
 */

/** Where a list keeps its newest item: at the top (a feed) or the bottom (a chat). */
type Newest = 'first' | 'last';

export function arrivalTracker(newest: Newest) {
  const known = new Set<string>();
  const arrived = new Set<string>();
  let ready = false;
  let newestKey: string | null = null;

  return {
    /** The list as it is now; `loaded` once its first answer is in. */
    see(keys: readonly string[], loaded: boolean) {
      if (!loaded) return;
      const head = keys.length === 0 ? null : newest === 'first' ? keys[0]! : keys.at(-1)!;
      if (!ready) {
        for (const key of keys) known.add(key);
        ready = true;
        newestKey = head;
        return;
      }
      const at = newestKey === null ? -1 : keys.indexOf(newestKey);
      keys.forEach((key, index) => {
        if (known.has(key)) return;
        known.add(key);
        // On the new side of what was newest, or the list was empty before.
        const isNew =
          newestKey === null || at === -1 || (newest === 'first' ? index < at : index > at);
        if (isNew) arrived.add(key);
      });
      newestKey = head;
    },
    arrived: (key: string) => arrived.has(key),
  };
}

/** `arrived(key)` for each item of a live list, kept for as long as the list is shown. */
export function useArrivals(
  keys: readonly string[],
  loaded: boolean,
  newest: Newest,
): (key: string) => boolean {
  const tracker = useRef<ReturnType<typeof arrivalTracker> | null>(null);
  tracker.current ??= arrivalTracker(newest);
  tracker.current.see(keys, loaded);
  return tracker.current.arrived;
}
