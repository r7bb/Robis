'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type BudgetList = ResponseOf<(typeof contracts)['budgets.list']>;
export type BudgetSummary = BudgetList['budgets'][number];
export type Budget = ResponseOf<(typeof contracts)['budgets.get']>['budget'];
export type BudgetLine = Budget['lines'][number];
export type CountedRequest = NonNullable<Budget['unassigned']>['requests'][number];
export type BudgetBody = BodyOf<(typeof contracts)['budgets.create']>;

/**
 * Every budget query of a workspace starts here, so one change refreshes
 * them all; the realtime `budgets.changed` makes the same keys stale.
 */
const budgetsKey = (workspaceId: string) => ['budgets', workspaceId] as const;
const linesKey = (workspaceId: string) => ['budget-lines', workspaceId] as const;

/** The budgets, in use first and newest first, each with its totals. */
export function useBudgets(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: [...budgetsKey(workspaceId), 'list'],
    queryFn: () => call(contracts['budgets.list'], { params: { workspaceId } }),
    enabled,
  });
}

/** One budget with its lines, and for a keeper the requests on each and those waiting for one. */
export function useBudget(workspaceId: string, budgetId: string | null) {
  return useQuery({
    queryKey: [...budgetsKey(workspaceId), 'one', budgetId],
    queryFn: () =>
      call(contracts['budgets.get'], { params: { workspaceId, budgetId: budgetId ?? '' } }),
    enabled: budgetId !== null,
  });
}

/** The spending lines of the budgets in use, by budget, for a request's picker. */
export function useBudgetLines(workspaceId: string) {
  return useQuery({
    queryKey: linesKey(workspaceId),
    queryFn: () => call(contracts['budgets.lines'], { params: { workspaceId } }),
  });
}

/** Read the budgets, the picker's lines and the requests again, as a change on this page moves them all. */
function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: budgetsKey(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: linesKey(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: ['reimbursements', workspaceId] }),
    ]);
}

/** Make a budget, or change one. */
export function useSaveBudget(workspaceId: string, budgetId?: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: BudgetBody) =>
      budgetId
        ? call(contracts['budgets.update'], { params: { workspaceId, budgetId }, body })
        : call(contracts['budgets.create'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** Archive a budget, bring it back, or delete it. */
export function useBudgetActions(workspaceId: string, budgetId: string) {
  const refresh = useRefresh(workspaceId);
  const params = { workspaceId, budgetId };
  const done = { onSettled: refresh };
  return {
    archive: useMutation({
      mutationFn: () => call(contracts['budgets.archive'], { params }),
      ...done,
    }),
    unarchive: useMutation({
      mutationFn: () => call(contracts['budgets.unarchive'], { params }),
      ...done,
    }),
    remove: useMutation({
      mutationFn: () => call(contracts['budgets.delete'], { params }),
      ...done,
    }),
  };
}

/** Put a reimbursement request on a budget line, or take it off (null). */
export function useSetBudgetLine(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (asked: { requestId: string; budgetLineId: string | null }) =>
      call(contracts['reimbursements.setBudgetLine'], {
        params: { workspaceId, requestId: asked.requestId },
        body: { budgetLineId: asked.budgetLineId },
      }),
    onSettled: refresh,
  });
}
