'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api.ts';
import { todayWindow } from '../../lib/today.ts';

/** A meeting someone else moved shows here within this long. */
const STALE_MS = 5 * 60_000;
/** How often "now" moves on, so the day's plan keeps up with the clock. */
const TICK_MS = 60_000;

export type TodayMeeting = ResponseOf<(typeof contracts)['meetings.mine']>['meetings'][number];

/**
 * The browser's clock, moving on each minute; null while rendering on the
 * server and for the first paint, so the page hydrates with what the server
 * sent rather than with a time the server could not know.
 */
export function useMinute(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Today's meetings in every workspace you are in, asked for once a day (and when stale). */
export function useTodayMeetings(now: Date | null) {
  const { from, to } = todayWindow(now ?? undefined);
  return useQuery({
    queryKey: ['my-meetings', from.toISOString(), to.toISOString()],
    queryFn: () =>
      call(contracts['meetings.mine'], {
        query: { from: from.toISOString(), to: to.toISOString() },
      }),
    staleTime: STALE_MS,
    enabled: now !== null,
  });
}
