import { z } from 'zod';
import { shiftDay } from './auto-cycles.ts';
import { daysInMonth } from './org-dates.ts';

/**
 * Review dates for documents: a policy or a handbook says how often it is
 * read again, and when that falls due. The cycle counts from when it was
 * set or last reviewed, whichever is later; marking it reviewed starts the
 * next one.
 */

/** The longest gap between reviews: two years. */
export const DOCUMENT_REVIEW_MONTHS_MAX = 24;

/** How many days ahead a review counts as coming up. */
export const DOCUMENT_REVIEW_SOON_DAYS = 14;

/** The choices offered; the API takes any whole number in range. */
export const DOCUMENT_REVIEW_CHOICES = [3, 6, 12, 24] as const;

export const documentReviewSchema = z.object({
  /** Months between reviews, or null to stop reviewing it. */
  everyMonths: z.number().int().min(1).max(DOCUMENT_REVIEW_MONTHS_MAX).nullable(),
});
export type DocumentReviewInput = z.infer<typeof documentReviewSchema>;

/** How a review stands today: in order, coming up, or past its day. */
export type ReviewStanding = 'ok' | 'soon' | 'due';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The day a review falls due: `months` after `fromDay` (YYYY-MM-DD, the
 * reader's own day the cycle started), on the same day of the month, or
 * the month's last day when it is shorter.
 */
export function reviewDueOn(fromDay: string, months: number): string {
  const [fromYear, fromMonth, fromDate] = fromDay.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const total = fromMonth - 1 + months;
  const year = fromYear + Math.floor(total / 12);
  const month = (total % 12) + 1;
  const day = Math.min(fromDate, daysInMonth(year, month));
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** How a review due on `dueOn` stands on `today`, both YYYY-MM-DD. */
export function reviewStanding(dueOn: string, today: string): ReviewStanding {
  if (dueOn < today) return 'due';
  return dueOn <= shiftDay(today, DOCUMENT_REVIEW_SOON_DAYS) ? 'soon' : 'ok';
}
