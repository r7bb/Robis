import {
  BUDGET_LINES_MAX,
  type BudgetLineKind,
  budgetDatesHold,
  formatAmount,
  leftOrOver,
  minorToDecimal,
  parsePlanned,
  shiftDay,
} from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { dayWords } from '../reimbursements/reimbursement-model.ts';

/**
 * A budget's words and its form without React (organization mode): its
 * days, what is left or how far over, a line's own figures, and the
 * form's draft checked into the body the API takes. Days are calendar
 * days, YYYY-MM-DD, so a test can fix the clock.
 */

/** A budget's days in words: "1 September to 31 January". */
export function budgetDays(
  budget: { startsOn: string; endsOn: string },
  today: string,
  locale: Locale = 'en',
): string {
  return translate(locale, 'budgets.days', {
    from: dayWords(budget.startsOn, today, locale),
    to: dayWords(budget.endsOn, today, locale),
  });
}

/** What remains to spend, or how far over: its label and the amount, never with a minus sign. */
export function remainingWords(
  remainingMinor: number,
  currency: string,
  locale: Locale = 'en',
): { label: string; amount: string; over: boolean } {
  const { kind, minor } = leftOrOver(remainingMinor);
  return {
    label: translate(locale, kind === 'over' ? 'budgets.summary.over' : 'budgets.summary.left'),
    amount: formatAmount(minor, currency, locale),
    over: kind === 'over',
  };
}

/**
 * A budget's totals in two lines for the welcome brief: what is left of the
 * planned spending, or how far over; then the income collected of what is
 * planned, or null when no income is planned.
 */
export function briefBudgetWords(
  budget: {
    currency: string;
    plannedSpendingMinor: number;
    remainingMinor: number;
    plannedIncomeMinor: number;
    collectedMinor: number;
  },
  locale: Locale = 'en',
): { spending: string; income: string | null; over: boolean } {
  const money = (minor: number) => formatAmount(minor, budget.currency, locale);
  const planned = money(budget.plannedSpendingMinor);
  const { kind, minor } = leftOrOver(budget.remainingMinor);
  const spending =
    kind === 'over'
      ? translate(locale, 'brief.budget.over', { over: money(minor), planned })
      : translate(locale, 'brief.budget.left', { left: money(minor), planned });
  const income =
    budget.plannedIncomeMinor > 0
      ? translate(locale, 'brief.budget.income', {
          collected: money(budget.collectedMinor),
          planned: money(budget.plannedIncomeMinor),
        })
      : null;
  return { spending, income, over: kind === 'over' };
}

/** What a spending line has left: planned less committed and paid; below nothing once over. */
export function lineRemaining(line: {
  plannedMinor: number;
  committedMinor: number;
  paidMinor: number;
}): number {
  return line.plannedMinor - line.committedMinor - line.paidMinor;
}

/**
 * For whoever decides a request on a line: what the line has left now, and
 * what approving would leave or how far over it would go. Null when the
 * request is in another currency than the line's budget, which it would
 * not count against.
 */
export function approvalHeadroom(
  line: { name: string; plannedMinor: number; committedMinor: number; paidMinor: number },
  budgetCurrency: string,
  request: { amountMinor: number; currency: string },
  locale: Locale = 'en',
): { text: string; over: boolean } | null {
  if (request.currency !== budgetCurrency) return null;
  const money = (minor: number) => formatAmount(minor, budgetCurrency, locale);
  const now = lineRemaining(line);
  const after = now - request.amountMinor;
  const before =
    now < 0
      ? translate(locale, 'budgets.headroom.alreadyOver', { line: line.name, over: money(-now) })
      : translate(locale, 'budgets.headroom.left', { line: line.name, left: money(now) });
  const then =
    after < 0
      ? translate(locale, 'budgets.headroom.thenOver', { over: money(-after) })
      : translate(locale, 'budgets.headroom.thenLeft', { left: money(after) });
  return { text: `${before}; ${then}`, over: after < 0 };
}

/** A line in the form, as typed; `key` keeps a new line's fields apart until it has an id. */
export type LineDraft = {
  key: string;
  id?: string;
  name: string;
  kind: BudgetLineKind;
  planned: string;
  duesPeriodId: string;
};

export type BudgetDraft = { name: string; startsOn: string; endsOn: string; lines: LineDraft[] };

/** A new, empty line of a kind. */
export function blankLine(key: string, kind: BudgetLineKind = 'spending'): LineDraft {
  return { key, name: '', kind, planned: '', duesPeriodId: '' };
}

/** The form's draft from a budget to change, or a new one with one empty spending line. */
export function draftOf(
  budget:
    | {
        name: string;
        startsOn: string;
        endsOn: string;
        lines: readonly {
          id: string;
          name: string;
          kind: BudgetLineKind;
          plannedMinor: number;
          dues: { periodId: string } | null;
        }[];
      }
    | undefined,
): BudgetDraft {
  if (!budget) return { name: '', startsOn: '', endsOn: '', lines: [blankLine('new-0')] };
  return {
    name: budget.name,
    startsOn: budget.startsOn,
    endsOn: budget.endsOn,
    lines: budget.lines.map((line) => ({
      key: line.id,
      id: line.id,
      name: line.name,
      kind: line.kind,
      planned: minorToDecimal(line.plannedMinor),
      duesPeriodId: line.dues?.periodId ?? '',
    })),
  };
}

const DAY_MS = 86_400_000;

/** Whole calendar days from one day to another. */
function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * A new budget's draft from one to copy for next term: the same lines and
 * planned amounts, starting the day after it ends and lasting as long,
 * a day shorter when a leap day would take it past a year.
 * The name is left for the keeper, since the term has a new one, and no
 * line keeps its dues period, since next term's dues are a new period.
 */
export function copyBudgetDraft(budget: {
  startsOn: string;
  endsOn: string;
  lines: { name: string; kind: BudgetLineKind; plannedMinor: number }[];
}): BudgetDraft {
  const startsOn = shiftDay(budget.endsOn, 1);
  let endsOn = shiftDay(startsOn, daysFrom(budget.startsOn, budget.endsOn));
  // A full year with a 29 February in it is a day too long for a year without.
  while (endsOn > startsOn && !budgetDatesHold(startsOn, endsOn)) endsOn = shiftDay(endsOn, -1);
  return {
    name: '',
    startsOn,
    endsOn,
    lines: budget.lines.map((line, index) => ({
      key: `copy-${index}`,
      name: line.name,
      kind: line.kind,
      planned: minorToDecimal(line.plannedMinor),
      duesPeriodId: '',
    })),
  };
}

/** A problem with the budget's own fields, or with one line's. */
export type BudgetProblems = {
  name?: MessageKey;
  startsOn?: MessageKey;
  endsOn?: MessageKey;
  lines?: MessageKey;
  /** By the line's key. */
  line: Record<string, { name?: MessageKey; planned?: MessageKey }>;
};

export type BudgetBodyDraft = {
  name: string;
  startsOn: string;
  endsOn: string;
  lines: {
    id?: string;
    name: string;
    kind: BudgetLineKind;
    plannedMinor: number;
    duesPeriodId: string | null;
  }[];
};

function datesProblems(draft: BudgetDraft): Pick<BudgetProblems, 'startsOn' | 'endsOn'> {
  if (!draft.startsOn) return { startsOn: 'budgets.form.dayMissing' };
  if (!draft.endsOn) return { endsOn: 'budgets.form.dayMissing' };
  return budgetDatesHold(draft.startsOn, draft.endsOn) ? {} : { endsOn: 'budgets.form.datesBad' };
}

function lineProblems(line: LineDraft) {
  const problems: { name?: MessageKey; planned?: MessageKey } = {};
  if (!line.name.trim()) problems.name = 'budgets.form.lineNameMissing';
  if (parsePlanned(line.planned) === null) problems.planned = 'budgets.form.plannedBad';
  return problems;
}

/** What is wrong with the form, by field and line; the body to send when nothing is. */
export function checkBudget(draft: BudgetDraft): {
  problems: BudgetProblems;
  body: BudgetBodyDraft | null;
} {
  const line: BudgetProblems['line'] = Object.fromEntries(
    draft.lines
      .map((one) => [one.key, lineProblems(one)] as const)
      .filter(([, found]) => Object.keys(found).length > 0),
  );
  const problems: BudgetProblems = {
    ...(draft.name.trim() ? {} : { name: 'budgets.form.nameMissing' as const }),
    ...datesProblems(draft),
    ...(draft.lines.length === 0 ? { lines: 'budgets.form.noLines' as const } : {}),
    ...(draft.lines.length > BUDGET_LINES_MAX
      ? { lines: 'budgets.form.tooManyLines' as const }
      : {}),
    line,
  };
  const clean =
    Object.keys(line).length === 0 &&
    !problems.name &&
    !problems.startsOn &&
    !problems.endsOn &&
    !problems.lines;
  if (!clean) return { problems, body: null };
  return {
    problems,
    body: {
      name: draft.name.trim(),
      startsOn: draft.startsOn,
      endsOn: draft.endsOn,
      lines: draft.lines.map((one) => ({
        ...(one.id ? { id: one.id } : {}),
        name: one.name.trim(),
        kind: one.kind,
        plannedMinor: parsePlanned(one.planned) ?? 0,
        duesPeriodId: one.kind === 'income' && one.duesPeriodId ? one.duesPeriodId : null,
      })),
    },
  };
}

/** Lines kept from the budget being changed that the draft leaves out: they will be removed. */
export function droppedLines(
  before: readonly { id: string; name: string }[],
  draft: readonly LineDraft[],
): { id: string; name: string }[] {
  const kept = new Set(draft.flatMap((line) => (line.id ? [line.id] : [])));
  return before.filter((line) => !kept.has(line.id));
}
