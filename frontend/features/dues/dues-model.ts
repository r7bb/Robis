import { type DuesMark, formatAmount } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { dayWords } from '../reimbursements/reimbursement-model.ts';

/**
 * The dues record's words and sums without React (organization mode): how
 * a roster stands, who is left to mark, a member's own line ("You paid on
 * 3 October", "Not marked yet: ask the Treasurer") and a period's amount
 * and due day. Days are calendar days, YYYY-MM-DD, so a test can fix the
 * clock; the components turn a moment into the reader's own day first.
 */

/** A mark as the roster shows it, its day already the reader's own. */
export type MarkFacts = {
  status: DuesMark;
  markedOn: string;
  markedByName: string | null;
};

export type RosterFilter = 'all' | 'unmarked';

export type RosterCounts = { paid: number; waived: number; unmarked: number };

/** How a roster stands: paid, waived, and not marked yet. */
export function rosterCounts(
  lines: readonly { mark: { status: DuesMark } | null }[],
): RosterCounts {
  return {
    paid: lines.filter((line) => line.mark?.status === 'paid').length,
    waived: lines.filter((line) => line.mark?.status === 'waived').length,
    unmarked: lines.filter((line) => line.mark === null).length,
  };
}

/** The lines a filter shows, in the order given: everyone, or those not marked yet. A new list. */
export function filterRoster<L extends { mark: unknown }>(
  lines: readonly L[],
  filter: RosterFilter,
): L[] {
  return filter === 'unmarked' ? lines.filter((line) => line.mark === null) : [...lines];
}

/**
 * Everyone not marked yet as @usernames on one line, in the roster's
 * order, for a keeper to paste into a reminder; empty when nobody is left.
 */
export function unmarkedMentions(
  lines: readonly { member: { username: string }; mark: unknown }[],
): string {
  return lines
    .filter((line) => line.mark === null)
    .map((line) => `@${line.member.username}`)
    .join(' ');
}

/** The counts in words, in the reader's language: "3 paid", "1 waived", "5 not marked". */
export function countWords(counts: RosterCounts, locale: Locale = 'en'): string[] {
  return [
    translate(locale, 'dues.counts.paid', { n: counts.paid }),
    translate(locale, 'dues.counts.waived', { n: counts.waived }),
    translate(locale, 'dues.counts.unmarked', { n: counts.unmarked }),
  ];
}

/** A status by name. */
export const STATUS_LABELS: Record<DuesMark | 'unmarked', MessageKey> = {
  paid: 'dues.status.paid',
  waived: 'dues.status.waived',
  unmarked: 'dues.status.unmarked',
};

/**
 * A member's own line for a period: paid on a day, waived, or not marked
 * yet, with who to ask (the paying seat by name, or an owner or admin
 * where no paying seat is set).
 */
export function ownStatusLine(
  mine: { status: DuesMark; markedOn: string } | null,
  asked: { today: string; payingSeat: string | null; locale?: Locale },
): string {
  const { today, payingSeat, locale = 'en' } = asked;
  if (mine?.status === 'paid') {
    return translate(locale, 'dues.mine.paid', { day: dayWords(mine.markedOn, today, locale) });
  }
  if (mine?.status === 'waived') return translate(locale, 'dues.mine.waived');
  return payingSeat
    ? translate(locale, 'dues.mine.askSeat', { seat: payingSeat })
    : translate(locale, 'dues.mine.askAdmin');
}

/** Who marked a line and when: "Dana, 3 October"; empty when it has no mark. */
export function markedByWords(mark: MarkFacts | null, today: string, locale: Locale = 'en') {
  if (!mark) return '';
  return translate(locale, 'dues.markedBy', {
    name: mark.markedByName ?? translate(locale, 'dues.formerMember'),
    day: dayWords(mark.markedOn, today, locale),
  });
}

/** A period's amount and due day: "£15.00 each, due 31 October". */
export function periodWords(
  period: { amountMinor: number; currency: string; dueOn: string | null },
  today: string,
  locale: Locale = 'en',
): string {
  const amount = translate(locale, 'dues.period.amount', {
    amount: formatAmount(period.amountMinor, period.currency, locale),
  });
  if (!period.dueOn) return amount;
  return `${amount}, ${translate(locale, 'dues.period.due', { day: dayWords(period.dueOn, today, locale) })}`;
}
