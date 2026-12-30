'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import type { DayRange } from './attendance-model.ts';

export type AttendanceRecord = ResponseOf<(typeof contracts)['attendance.record']>;

/**
 * The attendance record for a range: the meetings with attendance taken,
 * the reader's own count, and everyone's for an owner or admin. The last
 * range stays on screen while the next one loads.
 */
export function useAttendance(workspaceId: string, range: DayRange, enabled = true) {
  return useQuery({
    queryKey: ['attendance', workspaceId, range.from, range.to],
    queryFn: () =>
      call(contracts['attendance.record'], { params: { workspaceId }, query: { ...range } }),
    placeholderData: keepPreviousData,
    enabled,
  });
}
