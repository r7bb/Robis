'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { FIELD } from '../reimbursements/field.tsx';
import { useBudgetLines } from './use-budgets.ts';

/** The line a request already counts against, when it is not one offered: its budget was archived. */
type Current = { id: string; name: string; budgetName: string; archived: boolean } | null;

/**
 * A request's budget line, optional: the spending lines of the budgets in
 * use, grouped by budget, newest first, and None. A line on a budget since
 * archived stays shown while the request counts against it. Nothing at all
 * when no budget is in use and none is picked, so the form stays short.
 */
export function BudgetLineSelect({
  workspaceId,
  id,
  value,
  current = null,
  disabled = false,
  onChange,
}: {
  workspaceId: string;
  id: string;
  value: string;
  current?: Current;
  disabled?: boolean;
  onChange: (lineId: string) => void;
}) {
  const { t } = useT();
  const lines = useBudgetLines(workspaceId);
  const budgets = (lines.data?.budgets ?? []).filter((budget) => budget.lines.length > 0);
  const offered = budgets.some((budget) => budget.lines.some((line) => line.id === value));
  const keepCurrent = current !== null && current.id === value && !offered;
  if (budgets.length === 0 && !keepCurrent) return null;
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={FIELD}
    >
      <option value="">{t('reimburse.budgetLine.none')}</option>
      {keepCurrent ? (
        <option value={current.id}>
          {t(current.archived ? 'reimburse.budgetLine.archived' : 'reimburse.budgetLine.shown', {
            line: current.name,
            budget: current.budgetName,
          })}
        </option>
      ) : null}
      {budgets.map((budget) => (
        <optgroup key={budget.id} label={budget.name}>
          {budget.lines.map((line) => (
            <option key={line.id} value={line.id}>
              {line.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** Whether there is a line to pick at all: a budget in use with a spending line. */
export function useHasBudgetLines(workspaceId: string): boolean {
  const lines = useBudgetLines(workspaceId);
  return (lines.data?.budgets ?? []).some((budget) => budget.lines.length > 0);
}
