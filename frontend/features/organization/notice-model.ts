import { MEETING_NOTICE_DAYS_MAX, MEETING_NOTICE_DAYS_MIN } from '@robis/shared';

/**
 * The days of notice as typed into the organization settings: empty is
 * none (null), a whole number from 1 to 60 is that many days, and
 * anything else is not a number of days.
 */
export function parseNoticeDays(typed: string): number | null | 'invalid' {
  const text = typed.trim();
  if (text === '') return null;
  if (!/^\d+$/.test(text)) return 'invalid';
  const days = Number(text);
  return days >= MEETING_NOTICE_DAYS_MIN && days <= MEETING_NOTICE_DAYS_MAX ? days : 'invalid';
}
