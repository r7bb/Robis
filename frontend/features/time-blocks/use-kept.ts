'use client';

import { PLAN_HOURS_DEFAULT } from '@robis/shared';
import { useCallback, useEffect, useState } from 'react';
import type { HourWindow } from '../calendar/hour-window.ts';
import { type RunningTimer, readPlanHours, readTimer } from './plan-model.ts';

/**
 * What Plan my week keeps in this browser: the hours it shows, and a timer
 * started from a block. Read after the first paint, so the server's page
 * matches; blocked storage keeps them for now only.
 */

function useKept<T>(key: string, read: (stored: string | null) => T, initial: T) {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      setValue(read(localStorage.getItem(key)));
    } catch {
      setValue(initial);
    }
    // `read` and `initial` are fixed for each use below, so this runs once a key.
  }, [key, read, initial]);
  const keep = useCallback(
    (next: T | null) => {
      setValue(next ?? initial);
      try {
        if (next === null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Blocked storage: kept for now, gone next time.
      }
    },
    [key, initial],
  );
  return [value, keep] as const;
}

const DEFAULT_HOURS: HourWindow = { ...PLAN_HOURS_DEFAULT };

/** The hours the plan shows, 08:00 to 19:00 until changed. */
export function usePlanHours() {
  return useKept<HourWindow>('robis.plan.hours', readPlanHours, DEFAULT_HOURS);
}

/** The timer running in this workspace, if one was started from a block. */
export function useBlockTimer(workspaceId: string) {
  return useKept<RunningTimer | null>(`robis.plan.timer.${workspaceId}`, readTimer, null);
}
