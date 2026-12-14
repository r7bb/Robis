'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { call } from '../../lib/api.ts';
import { catchUpSince } from './catch-up.ts';

/** This browser's last visit, per person. */
const KEPT_PREFIX = 'robis:catch-up:';
/** This tab's window, per person, so a reload shows the same catch-up. */
const HELD_PREFIX = 'robis:catch-up-since:';

/** Storage refused (private browsing, say) costs only the memory: a day back each time. */
function shelf(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

function read(store: Storage | null, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(store: Storage | null, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Nowhere to keep it: the next visit reaches back a day instead.
  }
}

/**
 * The home's catch-up: what changed since this person last looked. The
 * moment is read from storage in an effect, never while rendering, so the
 * server's first paint and the browser's agree; until then nothing is asked.
 * `caughtUp` starts the window afresh from now.
 */
export function useCatchUp(userId: string | undefined) {
  const [since, setSince] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    const local = shelf('localStorage');
    const session = shelf('sessionStorage');
    const visit = catchUpSince({
      kept: read(local, KEPT_PREFIX + userId),
      held: read(session, HELD_PREFIX + userId),
      now: new Date(),
    });
    write(session, HELD_PREFIX + userId, visit.since);
    write(local, KEPT_PREFIX + userId, visit.keep);
    setSince(visit.since);
  }, [userId]);

  const caughtUp = useCallback(() => {
    if (!userId) return;
    const now = new Date().toISOString();
    write(shelf('sessionStorage'), HELD_PREFIX + userId, now);
    write(shelf('localStorage'), KEPT_PREFIX + userId, now);
    setSince(now);
  }, [userId]);

  const query = useQuery({
    queryKey: ['workspaces', 'catch-up', since],
    queryFn: () => call(contracts['workspaces.catchUp'], { query: { since: since! } }),
    enabled: since !== null,
    staleTime: 30_000,
  });

  return { since, query, caughtUp };
}
