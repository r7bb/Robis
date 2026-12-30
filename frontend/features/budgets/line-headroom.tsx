'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import type { ReimbursementDetail } from '../reimbursements/use-reimbursements.ts';
import { approvalHeadroom } from './budget-model.ts';
import { useBudget } from './use-budgets.ts';

/**
 * Beside the Approve button: what the request's budget line has left, and
 * what approving would leave or how far over it would go, so whoever
 * decides sees the plan before saying yes. Nothing for a request on no
 * line, on an archived budget, in another currency, or while the budget
 * cannot be read.
 */
export function LineHeadroom({
  workspaceId,
  request,
}: {
  workspaceId: string;
  request: ReimbursementDetail;
}) {
  const { locale } = useT();
  const line = request.budgetLine;
  const shown = line && !line.archived ? line : null;
  const found = useBudget(workspaceId, shown?.budgetId ?? null);
  if (!shown || !found.data) return null;
  const { budget } = found.data;
  const figures = budget.lines.find((one) => one.id === shown.id);
  if (figures?.kind !== 'spending') return null;
  const headroom = approvalHeadroom(figures, budget.currency, request, locale);
  if (!headroom) return null;
  return (
    <p
      data-line-headroom
      className={`text-sm tabular-nums ${headroom.over ? 'text-danger-soft' : 'text-muted'}`}
    >
      {headroom.text}
    </p>
  );
}
