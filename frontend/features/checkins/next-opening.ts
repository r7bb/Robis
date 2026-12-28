import { dayIn, shiftDay } from '@robis/shared';

/**
 * When the next check in round opens, put for the reader: later today,
 * tomorrow, or on a day, each on their own calendar (UI review 3,
 * finding 4). A round opens at nine on the workspace's clock, so before
 * nine on the opening day the next one is today's, and saying only the
 * day read as though a round should already be open.
 */
export type NextOpening = { when: 'today' | 'tomorrow' | 'day'; day: string };

export function nextOpening(opensAt: Date, now: Date, readerZone: string): NextOpening {
  const day = dayIn(opensAt, readerZone);
  const today = dayIn(now, readerZone);
  if (day === today) return { when: 'today', day };
  if (day === shiftDay(today, 1)) return { when: 'tomorrow', day };
  return { when: 'day', day };
}
