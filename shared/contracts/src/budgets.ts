import { parseMinorUpTo } from './reimbursements.ts';

/**
 * A term budget (organization mode): what the group plans to spend and to
 * take in over a term, line by line, held against the reimbursements
 * approved and paid on each spending line and the dues collected on an
 * income line linked to a dues period. A plan and a record only: no money
 * moves through Robis. Kept by the owners and admins; every member reads
 * the lines and the totals, never who filed what. The limits and the
 * sums live here, for the API, the database and the web app.
 */

/** A line is money going out (spending) or coming in (income). */
export const BUDGET_LINE_KINDS = ['spending', 'income'] as const;
export type BudgetLineKind = (typeof BUDGET_LINE_KINDS)[number];

/** Budgets in use in one workspace at once; archived ones do not count. */
export const BUDGETS_MAX = 20;
/** A budget's name, such as "Spring 2027". */
export const BUDGET_NAME_MAX = 80;
/** A line's name, such as "Room hire". */
export const BUDGET_LINE_NAME_MAX = 80;
/** Lines on one budget. */
export const BUDGET_LINES_MIN = 1;
export const BUDGET_LINES_MAX = 40;
/** The most one line may plan, in minor units: 1,000,000.00. */
export const BUDGET_PLANNED_MAX_MINOR = 100_000_000;
/** Requests a budget page lists at most on each line, and waiting for a line. */
export const BUDGET_REQUESTS_MAX = 500;

/**
 * The day a year after `day` ("YYYY-MM-DD"), as Postgres adds a year: 29
 * February goes to 28 February, so the API and the database agree.
 */
function yearAfter(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(year + 1, month - 1, date));
  const clamped = next.getUTCMonth() === month - 1 ? next : new Date(Date.UTC(year + 1, month, 0));
  return clamped.toISOString().slice(0, 10);
}

/**
 * Whether a budget's dates hold: it ends on or after the day it starts,
 * and before the same day a year on, so a term or a school year fits and
 * nothing longer does. Both days are "YYYY-MM-DD".
 */
export function budgetDatesHold(startsOn: string, endsOn: string): boolean {
  return endsOn >= startsOn && endsOn < yearAfter(startsOn);
}

/** What one line adds to a budget's totals, in minor units of the budget's currency. */
export type LineFigures = {
  kind: BudgetLineKind;
  plannedMinor: number;
  /** Approved and not yet paid. */
  committedMinor: number;
  paidMinor: number;
  /** Submitted and not yet decided. */
  waitingMinor: number;
  /** Dues collected on an income line linked to a period; null when none is counted. */
  collectedMinor: number | null;
};

export type BudgetTotals = {
  plannedSpendingMinor: number;
  committedMinor: number;
  paidMinor: number;
  waitingMinor: number;
  /** Planned spending less what is committed and paid; below nothing once over. */
  remainingMinor: number;
  plannedIncomeMinor: number;
  collectedMinor: number;
};

/** A budget's totals from its lines: spending lines' plans and actuals, income lines' plans and dues collected. */
export function budgetTotals(lines: readonly LineFigures[]): BudgetTotals {
  const spending = lines.filter((line) => line.kind === 'spending');
  const income = lines.filter((line) => line.kind === 'income');
  const sum = (of: readonly LineFigures[], pick: (line: LineFigures) => number) =>
    of.reduce((total, line) => total + pick(line), 0);
  const plannedSpendingMinor = sum(spending, (line) => line.plannedMinor);
  const committedMinor = sum(spending, (line) => line.committedMinor);
  const paidMinor = sum(spending, (line) => line.paidMinor);
  return {
    plannedSpendingMinor,
    committedMinor,
    paidMinor,
    waitingMinor: sum(spending, (line) => line.waitingMinor),
    remainingMinor: plannedSpendingMinor - committedMinor - paidMinor,
    plannedIncomeMinor: sum(income, (line) => line.plannedMinor),
    collectedMinor: sum(income, (line) => line.collectedMinor ?? 0),
  };
}

/** What is left to spend, or how far over it went: never a minus sign to read. */
export function leftOrOver(remainingMinor: number): { kind: 'left' | 'over'; minor: number } {
  return remainingMinor < 0
    ? { kind: 'over', minor: -remainingMinor }
    : { kind: 'left', minor: remainingMinor };
}

/**
 * What a line plans, as someone typed it, in minor units: nothing ("0",
 * "0.00") or an amount read as a request's is, up to
 * BUDGET_PLANNED_MAX_MINOR. Null for anything else.
 */
export function parsePlanned(typed: string): number | null {
  if (/^\s*0+(?:[.,]0{1,2})?\s*$/.test(typed)) return 0;
  return parseMinorUpTo(typed, BUDGET_PLANNED_MAX_MINOR);
}
