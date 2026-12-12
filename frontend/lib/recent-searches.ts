'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSyncEngine } from './sync.ts';

/** Searches kept, at most: enough to go back to, few enough to read at a glance. */
export const RECENT_MAX = 5;

/** The list with `query` first, kept once (in any case), the oldest past the most let go. */
export function withSearch(list: readonly string[], query: string): string[] {
  const words = query.replace(/\s+/g, ' ').trim();
  if (!words) return [...list];
  const same = words.toLowerCase();
  return [words, ...list.filter((one) => one.toLowerCase() !== same)].slice(0, RECENT_MAX);
}

const keyFor = (workspaceId: string) => `recent-searches:${workspaceId}`;

/**
 * Your recent searches in this workspace, on this device: kept as drafts
 * are, through the sync engine, so they go when you sign out and a shared
 * computer never shows the next person what you looked for.
 */
export function useRecentSearches(workspaceId: string) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    getSyncEngine()
      .recall<unknown>(keyFor(workspaceId))
      .catch(() => undefined)
      .then((kept) => {
        if (live && Array.isArray(kept)) {
          setRecent(
            kept.filter((one): one is string => typeof one === 'string').slice(0, RECENT_MAX),
          );
        }
      });
    return () => {
      live = false;
    };
  }, [workspaceId]);
  const keep = useCallback(
    (next: string[]) => {
      setRecent(next);
      void getSyncEngine()
        .remember(keyFor(workspaceId), next)
        .catch(() => undefined);
    },
    [workspaceId],
  );
  return {
    recent,
    add: (query: string) => keep(withSearch(recent, query)),
    clear: () => keep([]),
  };
}
