import { csvCell, minorToDecimal, slugify } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { lineRemaining } from './budget-model.ts';

/**
 * One budget as CSV, for a treasurer's spreadsheet or a report to the
 * finance office or an auditor: a row a line, spending first, with each
 * amount as a plain number a spreadsheet can sum. Made in the browser from
 * the budget already on screen, so it holds nothing the reader cannot
 * already see: totals only, never a request or who filed it. Headers and
 * kinds are in the reader's language; a name a spreadsheet would read as
 * a formula is kept as text (`csvCell`). Amounts are numbers Robis worked
 * out, never typed text, so they go in as they are: an overspent line's
 * -5.00 stays a number a spreadsheet can sum.
 */

type CsvLine = {
  name: string;
  kind: 'spending' | 'income';
  plannedMinor: number;
  committedMinor: number;
  paidMinor: number;
  waitingMinor: number;
  dues: { collectedMinor: number | null } | null;
};

const HEADER: readonly MessageKey[] = [
  'budgets.col.line',
  'budgets.csv.col.kind',
  'budgets.col.planned',
  'budgets.col.committed',
  'budgets.col.paid',
  'budgets.csv.col.waiting',
  'budgets.col.left',
  'budgets.col.collected',
  'budgets.csv.col.currency',
];

/** A cell Robis worked out: a plain decimal, or nothing. Safe as it is, unlike typed text. */
type Amount = { amount: string };

const amount = (minor: number | null): Amount => ({
  amount: minor === null ? '' : minorToDecimal(minor),
});
const NONE: Amount = { amount: '' };

const cell = (value: string | Amount) =>
  typeof value === 'string' ? csvCell(value) : value.amount;

function row(line: CsvLine, currency: string, locale: Locale): (string | Amount)[] {
  const kind = translate(locale, `budgets.kind.${line.kind}`);
  if (line.kind === 'income') {
    return [
      line.name,
      kind,
      amount(line.plannedMinor),
      NONE,
      NONE,
      NONE,
      NONE,
      amount(line.dues?.collectedMinor ?? null),
      currency,
    ];
  }
  return [
    line.name,
    kind,
    amount(line.plannedMinor),
    amount(line.committedMinor),
    amount(line.paidMinor),
    amount(line.waitingMinor),
    amount(lineRemaining(line)),
    NONE,
    currency,
  ];
}

export function budgetCsv(
  budget: { currency: string; lines: readonly CsvLine[] },
  locale: Locale,
): string {
  const ordered = [
    ...budget.lines.filter((line) => line.kind === 'spending'),
    ...budget.lines.filter((line) => line.kind === 'income'),
  ];
  const header = HEADER.map((key) => translate(locale, key));
  const rows = ordered.map((line) => row(line, budget.currency, locale));
  return `${[header, ...rows].map((cells) => cells.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** The file's name: "budget-spring-2027-2026-12-30.csv". */
export function budgetCsvName(budgetName: string, today: string): string {
  return `budget-${slugify(budgetName) || 'term'}-${today}.csv`;
}
