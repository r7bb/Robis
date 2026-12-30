'use client';

import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { formatAmount } from '@robis/shared';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { localDayOf } from '../reimbursements/reimbursement-model.ts';
import { budgetCsv, budgetCsvName } from './budget-csv.ts';
import { BudgetForm } from './budget-form.tsx';
import { BudgetLinesTable, RequestList } from './budget-lines-table.tsx';
import { budgetDays, remainingWords } from './budget-model.ts';
import { ConfirmButton } from './confirm-button.tsx';
import {
  type Budget,
  type CountedRequest,
  useBudget,
  useBudgetActions,
  useSetBudgetLine,
} from './use-budgets.ts';

/**
 * One budget as its section shows it: the summary at the top (planned
 * spending, committed and paid, what remains or how far over, planned
 * income and collected), its lines, and for an owner or admin the
 * approved and paid requests waiting for a line, with a line to pick for
 * each, and the budget's own Edit, Archive and Delete.
 */
export function BudgetDetail({
  workspaceId,
  budgetId,
  currency,
  onGone,
  onMade,
}: {
  workspaceId: string;
  budgetId: string;
  currency: string;
  onGone: () => void;
  /** A budget copied from this one for next term was saved. */
  onMade: (budgetId: string) => void;
}) {
  const { t } = useT();
  const found = useBudget(workspaceId, budgetId);
  const [editing, setEditing] = useState(false);
  const [copying, setCopying] = useState(false);
  if (found.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('budgets.oneFailed')}
      </p>
    );
  }
  if (found.isPending) {
    return (
      <div aria-hidden="true" className="h-40 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  const { budget, mayKeep } = found.data;
  if (editing) {
    return (
      <BudgetForm
        workspaceId={workspaceId}
        currency={currency}
        budget={budget}
        onDone={() => setEditing(false)}
      />
    );
  }
  if (copying) {
    return (
      <BudgetForm
        workspaceId={workspaceId}
        currency={currency}
        copyOf={budget}
        onDone={(made) => {
          setCopying(false);
          if (made) onMade(made);
        }}
      />
    );
  }
  return (
    <div className="space-y-5">
      <BudgetSummary budget={budget} />
      {mayKeep ? (
        <KeeperActions
          workspaceId={workspaceId}
          budget={budget}
          onEdit={() => setEditing(true)}
          onCopy={() => setCopying(true)}
          onGone={onGone}
        />
      ) : null}
      <DownloadCsv budget={budget} />
      <BudgetLinesTable workspaceId={workspaceId} budget={budget} />
      {budget.unassigned ? <Unassigned workspaceId={workspaceId} budget={budget} /> : null}
    </div>
  );
}

function BudgetSummary({ budget }: { budget: Budget }) {
  const { t, plural, locale } = useT();
  const today = localDayOf(new Date());
  const money = (minor: number) => formatAmount(minor, budget.currency, locale);
  const { totals } = budget;
  const remaining = remainingWords(totals.remainingMinor, budget.currency, locale);
  const headingId = useId();
  const figures = [
    { label: t('budgets.summary.plannedSpending'), value: money(totals.plannedSpendingMinor) },
    {
      label: t('budgets.summary.spent'),
      value: money(totals.committedMinor + totals.paidMinor),
      detail: t('budgets.summary.spentDetail', {
        committed: money(totals.committedMinor),
        paid: money(totals.paidMinor),
      }),
    },
    { label: remaining.label, value: remaining.amount, over: remaining.over },
    { label: t('budgets.summary.plannedIncome'), value: money(totals.plannedIncomeMinor) },
    { label: t('budgets.summary.collected'), value: money(totals.collectedMinor) },
  ];
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <h2 id={headingId} className="text-balance text-lg font-semibold text-content">
        {budget.name}
        {budget.archivedAt ? (
          <span className="ml-2 text-xs font-normal text-muted">{t('budgets.archivedTag')}</span>
        ) : null}
      </h2>
      <p className="mt-0.5 text-sm text-muted">{budgetDays(budget, today, locale)}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt className="text-xs text-faint">{figure.label}</dt>
            <dd
              className={`text-base font-semibold tabular-nums ${figure.over ? 'text-danger-soft' : 'text-content'}`}
            >
              {figure.value}
            </dd>
            {figure.detail ? <dd className="text-xs text-muted">{figure.detail}</dd> : null}
          </div>
        ))}
      </dl>
      {totals.waitingMinor > 0 ? (
        <p className="mt-3 text-xs text-muted">
          {t('budgets.summary.waiting', { amount: money(totals.waitingMinor) })}
        </p>
      ) : null}
      {totals.otherCurrency > 0 ? (
        <p className="mt-1 text-xs text-muted">
          {plural('budgets.otherCurrency', totals.otherCurrency)}
        </p>
      ) : null}
    </section>
  );
}

function actionFailure(error: unknown) {
  if (error instanceof ApiError && error.code === 'in_use') return 'budgets.inUse' as const;
  if (error instanceof ApiError && error.code === 'too_many') return 'budgets.tooMany' as const;
  return 'budgets.actionFailed' as const;
}

/** The budget's lines as a CSV file, for anyone who reads the budget: totals only. */
function DownloadCsv({ budget }: { budget: Budget }) {
  const { t, locale } = useT();
  return (
    <Button
      size="sm"
      variant="ghost"
      className="min-h-6"
      data-budget-csv
      aria-label={t('budgets.csv.downloadFor', { name: budget.name })}
      onClick={() =>
        saveFile(
          budgetCsvName(budget.name, localDayOf(new Date())),
          budgetCsv(budget, locale),
          'text/csv;charset=utf-8',
        )
      }
    >
      <DownloadSimpleIcon size={14} aria-hidden="true" />
      {t('budgets.csv.download')}
    </Button>
  );
}

/** An owner's or admin's Edit, Copy for next term, Archive or Bring back, and Delete, each archive or delete asking first. */
function KeeperActions({
  workspaceId,
  budget,
  onEdit,
  onCopy,
  onGone,
}: {
  workspaceId: string;
  budget: Budget;
  onEdit: () => void;
  onCopy: () => void;
  onGone: () => void;
}) {
  const { t } = useT();
  const actions = useBudgetActions(workspaceId, budget.id);
  const name = { name: budget.name };
  const busy = actions.archive.isPending || actions.unarchive.isPending || actions.remove.isPending;
  const failed = [actions.archive, actions.unarchive, actions.remove].find((one) => one.isError);
  const inUse = budget.archivedAt === null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {inUse ? (
          <Button
            size="sm"
            variant="ghost"
            className="min-h-6"
            aria-label={t('budgets.editFor', name)}
            onClick={onEdit}
          >
            {t('budgets.edit')}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          className="min-h-6"
          aria-label={t('budgets.copyFor', name)}
          onClick={onCopy}
        >
          {t('budgets.copy')}
        </Button>
        {inUse ? (
          <ConfirmButton
            ask={{ text: t('budgets.archive'), label: t('budgets.archiveFor', name) }}
            question={t('budgets.archiveConfirm', name)}
            yes={{ text: t('budgets.archiveYes'), label: t('budgets.archiveYesFor', name) }}
            keep={{ text: t('budgets.archiveKeep'), label: t('budgets.archiveKeepFor', name) }}
            busy={busy}
            onConfirm={() => actions.archive.mutate()}
          />
        ) : (
          <Button
            size="sm"
            variant="ghost"
            className="min-h-6"
            disabled={busy}
            aria-label={t('budgets.unarchiveFor', name)}
            onClick={() => actions.unarchive.mutate()}
          >
            {t('budgets.unarchive')}
          </Button>
        )}
        <ConfirmButton
          ask={{ text: t('budgets.delete'), label: t('budgets.deleteFor', name) }}
          question={t('budgets.deleteConfirm', name)}
          yes={{ text: t('budgets.deleteYes'), label: t('budgets.deleteYesFor', name) }}
          keep={{ text: t('budgets.deleteKeep'), label: t('budgets.deleteKeepFor', name) }}
          busy={busy}
          onConfirm={() => actions.remove.mutate(undefined, { onSuccess: onGone })}
        />
      </div>
      {failed ? <InlineError>{t(actionFailure(failed.error))}</InlineError> : null}
    </div>
  );
}

/**
 * For an owner or admin: approved and paid requests spent within the
 * budget's days that count against no line yet, each with a line to pick.
 * Picking saves it at once, and it leaves the list.
 */
function Unassigned({ workspaceId, budget }: { workspaceId: string; budget: Budget }) {
  const { t } = useT();
  const headingId = useId();
  const setLine = useSetBudgetLine(workspaceId);
  const unassigned = budget.unassigned ?? { count: 0, requests: [] };
  const spending = budget.lines.filter((line) => line.kind === 'spending');
  const archived = budget.archivedAt !== null;
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3 id={headingId} className="text-sm font-semibold text-content">
        {t('budgets.unassigned.heading', { n: unassigned.count })}
      </h3>
      {unassigned.count === 0 ? (
        <p className="text-sm text-muted">{t('budgets.unassigned.none')}</p>
      ) : (
        <div className="rounded-xl border border-line/70 bg-raised px-4 py-3 text-sm shadow-card">
          <p className="text-xs text-muted">
            {archived || spending.length === 0
              ? t('budgets.unassigned.cannotPick')
              : t('budgets.unassigned.lead')}
          </p>
          <RequestList
            workspaceId={workspaceId}
            requests={unassigned.requests}
            after={
              archived || spending.length === 0
                ? undefined
                : (request) => (
                    <LinePick
                      request={request}
                      lines={spending}
                      busy={setLine.isPending}
                      onPick={(budgetLineId) =>
                        setLine.mutate({ requestId: request.id, budgetLineId })
                      }
                    />
                  )
            }
          />
          {unassigned.requests.length < unassigned.count ? (
            <p className="mt-2 text-xs text-faint">
              {t('budgets.unassigned.more', {
                shown: unassigned.requests.length,
                n: unassigned.count,
              })}
            </p>
          ) : null}
          {setLine.isError ? <InlineError>{t('budgets.unassigned.failed')}</InlineError> : null}
        </div>
      )}
    </section>
  );
}

/** The small select a request waiting for a line gets: its lines, saved as soon as one is picked. */
function LinePick({
  request,
  lines,
  busy,
  onPick,
}: {
  request: CountedRequest;
  lines: readonly { id: string; name: string }[];
  busy: boolean;
  onPick: (lineId: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <span className="shrink-0">
      <label htmlFor={id} className="sr-only">
        {t('budgets.unassigned.pickFor', { purpose: request.purpose })}
      </label>
      <select
        id={id}
        value=""
        disabled={busy}
        onChange={(event) => {
          if (event.target.value) onPick(event.target.value);
        }}
        className="min-h-6 rounded-md border border-line bg-surface px-2 py-1 text-sm text-content focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <option value="">{t('budgets.unassigned.pick')}</option>
        {lines.map((line) => (
          <option key={line.id} value={line.id}>
            {line.name}
          </option>
        ))}
      </select>
    </span>
  );
}
