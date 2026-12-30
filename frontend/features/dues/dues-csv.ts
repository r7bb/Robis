import { csvCell, type DuesMark, minorToDecimal, slugify } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { STATUS_LABELS } from './dues-model.ts';

/**
 * One dues roster as CSV, for a Treasurer’s spreadsheet or a committee
 * report: a row a member, in the roster’s order, with the amount as a
 * plain number a spreadsheet can sum. Made in the browser from the roster
 * already on screen, so it holds nothing the keeper cannot already see.
 * Headers and statuses are in the reader’s language; a cell a spreadsheet
 * would read as a formula is kept as text (`csvCell`).
 */

type CsvLine = {
  member: { name: string; username: string };
  mark: {
    status: DuesMark;
    note: string | null;
    markedOn: string;
    markedByName: string | null;
  } | null;
};

const HEADER: readonly MessageKey[] = [
  'dues.csv.col.name',
  'dues.csv.col.username',
  'dues.csv.col.status',
  'dues.csv.col.amount',
  'dues.csv.col.currency',
  'dues.csv.col.markedOn',
  'dues.csv.col.markedBy',
  'dues.csv.col.note',
];

export function duesCsv(
  period: { amountMinor: number; currency: string },
  lines: readonly CsvLine[],
  locale: Locale,
): string {
  const amount = minorToDecimal(period.amountMinor);
  const rows = lines.map(({ member, mark }) => [
    member.name,
    member.username,
    translate(locale, STATUS_LABELS[mark?.status ?? 'unmarked']),
    amount,
    period.currency,
    mark?.markedOn ?? '',
    mark ? (mark.markedByName ?? translate(locale, 'dues.formerMember')) : '',
    mark?.note ?? '',
  ]);
  const header = HEADER.map((key) => translate(locale, key));
  return `${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** The file’s name: "dues-spring-term-2026-12-30.csv". */
export function duesCsvName(periodName: string, today: string): string {
  return `dues-${slugify(periodName) || 'period'}-${today}.csv`;
}
