'use client';

import { can, formatAmount, type Role } from '@robis/shared';
import { useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { localDayOf } from '../reimbursements/reimbursement-model.ts';
import { BudgetDetail } from './budget-detail.tsx';
import { BudgetForm } from './budget-form.tsx';
import { budgetDays, remainingWords } from './budget-model.ts';
import { type BudgetList, type BudgetSummary, useBudgets } from './use-budgets.ts';

const EMPTY_BOX =
  'rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card';

/**
 * The Budget page (organization mode), beside Dues: the term budgets,
 * those in use newest first and the archived ones folded away, and the
 * one chosen (the newest in use to begin with) with its summary and
 * lines. An owner or admin makes and changes budgets and puts approved
 * and paid requests on a line; every other member reads the lines and
 * totals. A guest reads nothing here.
 */
export function BudgetsView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const list = useBudgets(workspaceId, member);
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('budgets.guest')}</p>;
  if (list.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('budgets.listFailed')}
      </p>
    );
  }
  if (list.isPending) {
    return (
      <div aria-hidden="true" className="h-24 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  return <BudgetsLoaded workspaceId={workspaceId} list={list.data} />;
}

/** The page once the budgets are read: a new budget for a keeper, the lists, and the one chosen. */
function BudgetsLoaded({ workspaceId, list }: { workspaceId: string; list: BudgetList }) {
  const { t } = useT();
  const [adding, setAdding] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const { budgets, mayKeep, currency } = list;
  const inUse = budgets.filter((budget) => budget.archivedAt === null);
  const archived = budgets.filter((budget) => budget.archivedAt !== null);
  const chosen = budgets.find((budget) => budget.id === chosenId) ?? inUse[0] ?? null;
  return (
    <div className="space-y-6">
      <p className="max-w-[60ch] text-pretty text-sm text-muted">{t('budgets.noMoney')}</p>
      {mayKeep && adding ? (
        <BudgetForm
          workspaceId={workspaceId}
          currency={currency}
          onDone={(made) => {
            setAdding(false);
            if (made) setChosenId(made);
          }}
        />
      ) : null}
      {mayKeep && !adding ? (
        <Button variant="primary" onClick={() => setAdding(true)}>
          {t('budgets.new')}
        </Button>
      ) : null}
      {budgets.length === 0 ? (
        <p className={EMPTY_BOX}>{t(mayKeep ? 'budgets.empty.keeper' : 'budgets.empty.member')}</p>
      ) : null}
      {inUse.length > 0 ? (
        <BudgetRows
          label={t('budgets.inUseHeading')}
          budgets={inUse}
          chosenId={chosen?.id ?? null}
          onChoose={setChosenId}
        />
      ) : null}
      {chosen ? (
        <BudgetDetail
          key={chosen.id}
          workspaceId={workspaceId}
          budgetId={chosen.id}
          currency={currency}
          onGone={() => setChosenId(null)}
          onMade={setChosenId}
        />
      ) : null}
      {archived.length > 0 ? (
        <details className="group">
          <summary className="inline-flex min-h-6 cursor-pointer items-center rounded text-sm font-semibold text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
            {t('budgets.archivedHeading', { n: archived.length })}
          </summary>
          <div className="mt-2">
            <BudgetRows
              label={t('budgets.archivedList')}
              budgets={archived}
              chosenId={chosen?.id ?? null}
              onChoose={setChosenId}
            />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function BudgetRows({
  label,
  budgets,
  chosenId,
  onChoose,
}: {
  label: string;
  budgets: readonly BudgetSummary[];
  chosenId: string | null;
  onChoose: (id: string) => void;
}) {
  const { t, locale } = useT();
  const headingId = useId();
  const today = localDayOf(new Date());
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="sr-only">
        {label}
      </h2>
      <ul className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
        {budgets.map((budget) => {
          const remaining = remainingWords(budget.totals.remainingMinor, budget.currency, locale);
          return (
            <li key={budget.id} className={budget.id === chosenId ? 'bg-surface' : ''}>
              <button
                type="button"
                aria-pressed={budget.id === chosenId}
                onClick={() => onChoose(budget.id)}
                className="flex min-h-6 w-full flex-col gap-0.5 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft sm:flex-row sm:items-baseline sm:gap-4"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-content">{budget.name}</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {budgetDays(budget, today, locale)}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-xs tabular-nums ${remaining.over ? 'text-danger-soft' : 'text-muted'}`}
                >
                  {t('budgets.listRemaining', {
                    label: remaining.label,
                    amount: remaining.amount,
                    planned: formatAmount(
                      budget.totals.plannedSpendingMinor,
                      budget.currency,
                      locale,
                    ),
                  })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
