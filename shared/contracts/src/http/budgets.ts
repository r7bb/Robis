import { z } from 'zod';
import {
  BUDGET_LINE_KINDS,
  BUDGET_LINE_NAME_MAX,
  BUDGET_LINES_MAX,
  BUDGET_LINES_MIN,
  BUDGET_NAME_MAX,
  BUDGET_PLANNED_MAX_MINOR,
  budgetDatesHold,
} from '../budgets.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { REIMBURSEMENT_STATES } from '../reimbursements.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { currency } from './reimbursements.ts';

/**
 * Term budgets (organization mode): the owners and admins plan a term's
 * spending and income line by line; reimbursements approved and paid on a
 * spending line, and dues collected on an income line linked to a dues
 * period, are held against the plan. A plan and a record only: no money
 * moves through Robis. Every route needs `reimbursement:file` (members and
 * up, never a guest or an agent); every member reads the lines and the
 * totals, and only the owners and admins see which requests count where.
 * Ids in paths stay plain strings: one that is not here is a 404.
 */

/** Words as written, without hidden marks, trimmed; nothing but those is blank. */
const words = (max: number, blank: string) =>
  z
    .string()
    .trim()
    .min(1, blank)
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim())
    .pipe(z.string().min(1, blank));

const kind = z.enum(BUDGET_LINE_KINDS);

const lineInput = z
  .object({
    /** On an edit, the line being kept; left out for a new one. */
    id: uuid.optional(),
    name: words(BUDGET_LINE_NAME_MAX, 'Name the line'),
    kind,
    /** What is planned, in the budget's minor units (cents); nothing is fine. */
    plannedMinor: z
      .number()
      .int('Give the amount in cents')
      .min(0, 'Plan nothing or more')
      .max(BUDGET_PLANNED_MAX_MINOR, 'That is more than one line may plan'),
    /** For an income line: the dues period it collects, if any. */
    duesPeriodId: uuid.nullable().optional(),
  })
  .refine((line) => line.kind === 'income' || !line.duesPeriodId, {
    message: 'Only an income line collects dues',
    path: ['duesPeriodId'],
  });

const budgetInput = z
  .object({
    name: words(BUDGET_NAME_MAX, 'Name the budget'),
    startsOn: dueDateSchema,
    endsOn: dueDateSchema,
    /** In the order they are shown. */
    lines: z.array(lineInput).min(BUDGET_LINES_MIN).max(BUDGET_LINES_MAX),
  })
  .refine(({ startsOn, endsOn }) => budgetDatesHold(startsOn, endsOn), {
    message: 'End on or after the start, within a year',
    path: ['endsOn'],
  });

/** A request counted on a line, or waiting for one, as the owners and admins see it. */
const counted = z.object({
  id: uuid,
  purpose: z.string(),
  amountMinor: z.number().int(),
  currency,
  state: z.enum(REIMBURSEMENT_STATES),
  spentOn: z.string(),
});

const line = z.object({
  id: uuid,
  name: z.string(),
  kind,
  plannedMinor: z.number().int(),
  /** Spending: approved and not yet paid, paid, and submitted but not decided, in the budget's currency. */
  committedMinor: z.number().int(),
  paidMinor: z.number().int(),
  waitingMinor: z.number().int(),
  /** Requests on the line in another currency: not counted. */
  otherCurrency: z.number().int(),
  /** Income linked to a dues period: the period, and what its paid marks collected. */
  dues: z
    .object({
      periodId: uuid,
      name: z.string(),
      currency,
      paidCount: z.number().int(),
      /** Paid marks times the period's amount; null when the period is in another currency. */
      collectedMinor: z.number().int().nullable(),
    })
    .nullable(),
  /** For the owners and admins: the requests on the line, newest spent first. Null for everyone else. */
  requests: z.array(counted).nullable(),
});

const totals = z.object({
  plannedSpendingMinor: z.number().int(),
  committedMinor: z.number().int(),
  paidMinor: z.number().int(),
  waitingMinor: z.number().int(),
  /** Planned spending less committed and paid: below nothing once over. */
  remainingMinor: z.number().int(),
  plannedIncomeMinor: z.number().int(),
  collectedMinor: z.number().int(),
  /** Requests on its lines in another currency, not counted. */
  otherCurrency: z.number().int(),
});

const summary = z.object({
  id: uuid,
  name: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  currency,
  archivedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  totals,
});

const budget = summary.extend({
  lines: z.array(line),
  /**
   * For the owners and admins: approved and paid requests spent within the
   * budget's days that count against no line yet, newest spent first, and
   * how many there are in all. Null for everyone else.
   */
  unassigned: z.object({ count: z.number().int(), requests: z.array(counted) }).nullable(),
});

const budgetParams = workspaceParams.extend({ budgetId: z.string() });

export const budgetContracts = {
  'budgets.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/budgets',
    summary:
      'The term budgets, those in use first and newest first, each with its totals: planned spending, committed, paid and what remains, planned income and dues collected.',
    params: workspaceParams,
    response: z.object({
      budgets: z.array(summary),
      /** Whether the reader makes and changes budgets: an owner or admin. */
      mayKeep: z.boolean(),
      /** The currency a new budget counts in: the workspace’s reimbursement currency. */
      currency,
    }),
  }),
  'budgets.lines': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/budget-lines',
    summary:
      'The spending lines of the budgets in use, by budget, for picking the line a reimbursement request counts against.',
    params: workspaceParams,
    response: z.object({
      budgets: z.array(
        z.object({
          id: uuid,
          name: z.string(),
          startsOn: z.string(),
          endsOn: z.string(),
          currency,
          lines: z.array(z.object({ id: uuid, name: z.string() })),
        }),
      ),
    }),
  }),
  'budgets.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/budgets/:budgetId',
    summary:
      'One budget with its lines: what each plans and, for spending, what is committed, paid and waiting; for income linked to dues, what was collected. Owners and admins also see the requests on each line and those waiting for a line.',
    params: budgetParams,
    response: z.object({ budget, mayKeep: z.boolean() }),
  }),
  'budgets.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/budgets',
    summary:
      'Make a budget: its name, its days (at most a year), and 1 to 40 lines, each spending or income with what is planned in cents. It counts in the workspace’s reimbursement currency. Owners and admins.',
    params: workspaceParams,
    body: budgetInput,
    status: 201,
    response: z.object({ budget }),
  }),
  'budgets.update': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/budgets/:budgetId',
    summary:
      'Change a budget in use and its lines. A line kept names its id; one left out is removed, and the requests on it count against no line. Owners and admins.',
    params: budgetParams,
    body: budgetInput,
    response: z.object({ budget }),
  }),
  'budgets.archive': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/budgets/:budgetId/archive',
    summary: 'Archive a budget once its term is over: it is kept, read only. Owners and admins.',
    params: budgetParams,
    response: z.object({ budget }),
  }),
  'budgets.unarchive': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/budgets/:budgetId/unarchive',
    summary: 'Bring an archived budget back into use. Owners and admins.',
    params: budgetParams,
    response: z.object({ budget }),
  }),
  'budgets.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/budgets/:budgetId',
    summary:
      'Delete a budget no reimbursement request counts against; one with requests on its lines is archived instead. Owners and admins.',
    params: budgetParams,
    status: 204,
    response: null,
  }),
};
