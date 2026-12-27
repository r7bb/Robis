import { daysSince, type IssueStatus } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';
import { stuckMark } from '../../lib/time-in-status.ts';

/**
 * The small marks on a card's last line (due, blocked, stuck and the rest),
 * so a busy board stays readable: at most three show, the most pressing
 * first, and the others are counted as "+2" with each named in its hint.
 * Labels have their own count (card-labels.ts) and the face its own place.
 * No React.
 */

/** How many marks a card shows before it counts the rest. */
export const CARD_MARKS_SHOWN = 3;

/**
 * Every mark a card can carry, most pressing first: past its due day, then
 * waiting on something, then the due day itself; after those, what asks
 * something of someone, and last what is only for information.
 */
const MARK_ORDER = [
  'overdue',
  'blocked',
  'due',
  'target',
  'awaiting',
  'stuck',
  'holds',
  'away',
  'carried',
  'milestone',
  'subIssues',
  'checklist',
  'estimate',
  'customers',
  'asked',
  'comments',
  'draft',
] as const;

export type MarkKind = (typeof MARK_ORDER)[number];

/** The marks to show, in order, and the rest counted and named, for the "+N" and its hint. */
export function cardMarks<M extends { kind: MarkKind; said: string }>(
  marks: readonly M[],
  limit: number = CARD_MARKS_SHOWN,
): { shown: M[]; more: { count: number; names: string } } {
  const ordered = [...marks].sort(
    (a, b) => MARK_ORDER.indexOf(a.kind) - MARK_ORDER.indexOf(b.kind),
  );
  const rest = ordered.slice(limit);
  return {
    shown: ordered.slice(0, limit),
    more: { count: rest.length, names: rest.map((mark) => mark.said).join(', ') },
  };
}

/**
 * How long a card has sat in progress or in review, once that is a week or
 * more: "10d" beside a clock, and "In progress for 10 days" in its hint and
 * read aloud, the status in the reader's language. The same rule as the
 * board's Stuck filter (`stuckMark`); nothing for any other column.
 */
export function timeInColumn(
  status: IssueStatus,
  since: string | Date | null | undefined,
  now: Date = new Date(),
  locale: Locale = 'en',
): { text: string; title: string } | null {
  if (!since || !stuckMark(status, since, now, locale)) return null;
  const days = daysSince(since, now);
  return {
    text: translate(locale, 'board.daysShort', { count: String(days) }),
    title: translate(locale, `stuck.${status as 'IN_PROGRESS' | 'IN_REVIEW'}`, {
      span: translatePlural(locale, 'span.days', days),
    }),
  };
}
