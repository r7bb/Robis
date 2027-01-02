'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * A short list kept in this browser (folded groups, hidden columns), read
 * after the first paint so the server's page matches, and written on each
 * change. Blocked storage keeps the list for now only. With no key there
 * is nothing to keep, and the list is empty.
 */

/** The list with `item` added, or taken out if it was there; the list given is left alone. */
export function toggleIn<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** `read` turns what was kept into the list, safely; it must not change between renders. */
export function useStoredList<T>(key: string | null, read: (stored: string | null) => T[]) {
  const [list, setList] = useState<T[]>([]);
  useEffect(() => {
    if (!key) {
      setList([]);
      return;
    }
    try {
      setList(read(localStorage.getItem(key)));
    } catch {
      setList([]);
    }
  }, [key, read]);

  const replace = useCallback(
    (next: T[]) => {
      setList(next);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Blocked storage: kept for now, gone next time.
      }
    },
    [key],
  );
  const toggle = useCallback((item: T) => replace(toggleIn(list, item)), [replace, list]);

  return { list, toggle, replace };
}
