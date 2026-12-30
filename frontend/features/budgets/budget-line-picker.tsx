'use client';

import { useId } from 'react';
import { InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { Field } from '../reimbursements/field.tsx';
import type { ReimbursementDetail } from '../reimbursements/use-reimbursements.ts';
import { BudgetLineSelect, useHasBudgetLines } from './budget-line-select.tsx';
import { useSetBudgetLine } from './use-budgets.ts';

/**
 * A request's budget line on its own page: which line it counts against,
 * and for whoever may pick it (an owner or admin, an approving seat, or
 * the requester while it is theirs to change) a select that saves the
 * moment a line is picked. Nothing when it has no line and none can be
 * picked here.
 */
export function BudgetLinePicker({
  workspaceId,
  request,
}: {
  workspaceId: string;
  request: ReimbursementDetail;
}) {
  const { t } = useT();
  const id = useId();
  const setLine = useSetBudgetLine(workspaceId);
  const hasLines = useHasBudgetLines(workspaceId);
  const line = request.budgetLine;
  const mayPick = request.may.setBudgetLine && (hasLines || line !== null);
  if (!mayPick) {
    if (!line) return null;
    return (
      <p className="text-sm text-muted">
        <span className="text-faint">{t('reimburse.budgetLine')}: </span>
        <span className="text-content">
          {t(line.archived ? 'reimburse.budgetLine.archived' : 'reimburse.budgetLine.shown', {
            line: line.name,
            budget: line.budgetName,
          })}
        </span>
      </p>
    );
  }
  return (
    <div className="max-w-sm">
      <Field label={t('reimburse.budgetLine')} id={id} hint={t('reimburse.budgetLine.hint')}>
        <BudgetLineSelect
          workspaceId={workspaceId}
          id={id}
          value={line?.id ?? ''}
          current={line}
          disabled={setLine.isPending}
          onChange={(lineId) =>
            setLine.mutate({ requestId: request.id, budgetLineId: lineId || null })
          }
        />
      </Field>
      {setLine.isError ? <InlineError>{t('reimburse.budgetLine.failed')}</InlineError> : null}
    </div>
  );
}
