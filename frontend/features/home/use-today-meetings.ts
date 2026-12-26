'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { todayWindow } from '../../lib/today.ts';

/** A meeting someone else moved shows here within this long. */
const STALE_MS = 5 * 60_000;
export type TodayMeeting = ResponseOf<(typeof contracts)['meetings.mine']>['meetings'][number];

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
