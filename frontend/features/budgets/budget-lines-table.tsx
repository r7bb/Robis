'use client';

import { formatAmount } from '@robis/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { dayWords, localDayOf, STATE_LABELS } from '../reimbursements/reimbursement-model.ts';
import { lineRemaining, remainingWords } from './budget-model.ts';
import type { Budget, BudgetLine, CountedRequest } from './use-budgets.ts';

/**
 * A budget's lines as two tables, spending then income: what each plans
 * and, for spending, what is committed, paid and left; for income linked
 * to dues, what was collected. On a phone the figures after the first
 * fold under the line's name, so nothing scrolls sideways. An owner or
 * admin also opens the requests counted on each spending line.
 */
export function BudgetLinesTable({ workspaceId, budget }: { workspaceId: string; budget: Budget }) {
  const { t } = useT();
  const spending = budget.lines.filter((line) => line.kind === 'spending');
  const income = budget.lines.filter((line) => line.kind === 'income');
  return (
    <div className="space-y-5">
      {spending.length > 0 ? (
        <section aria-labelledby={`${budget.id}-spending`} className="space-y-2">
          <h3 id={`${budget.id}-spending`} className="text-sm font-semibold text-content">
            {t('budgets.spendingHeading')}
          </h3>
          <div className="overflow-x-auto rounded-xl border border-line/70 bg-raised shadow-card">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {t('budgets.spendingCaption', { name: budget.name })}
              </caption>
              <thead className="border-b border-line/60 text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    {t('budgets.col.line')}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    {t('budgets.col.planned')}
                  </th>
                  <th scope="col" className="hidden px-4 py-2 text-right font-medium sm:table-cell">
                    {t('budgets.col.committed')}
                  </th>
                  <th scope="col" className="hidden px-4 py-2 text-right font-medium sm:table-cell">
                    {t('budgets.col.paid')}
                  </th>
                  <th scope="col" className="hidden px-4 py-2 text-right font-medium sm:table-cell">
                    {t('budgets.col.left')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {spending.map((line) => (
                  <SpendingRow
                    key={line.id}
                    workspaceId={workspaceId}
                    line={line}
                    currency={budget.currency}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {income.length > 0 ? (
        <section aria-labelledby={`${budget.id}-income`} className="space-y-2">
          <h3 id={`${budget.id}-income`} className="text-sm font-semibold text-content">
            {t('budgets.incomeHeading')}
          </h3>
          <div className="overflow-x-auto rounded-xl border border-line/70 bg-raised shadow-card">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {t('budgets.incomeCaption', { name: budget.name })}
              </caption>
              <thead className="border-b border-line/60 text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    {t('budgets.col.line')}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    {t('budgets.col.planned')}
                  </th>
                  <th scope="col" className="hidden px-4 py-2 text-right font-medium sm:table-cell">
                    {t('budgets.col.collected')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {income.map((line) => (
                  <IncomeRow key={line.id} line={line} currency={budget.currency} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function SpendingRow({
  workspaceId,
  line,
  currency,
}: {
  workspaceId: string;
  line: BudgetLine;
  currency: string;
}) {
  const { t, plural, locale } = useT();
  const money = (minor: number) => formatAmount(minor, currency, locale);
  const left = remainingWords(lineRemaining(line), currency, locale);
  const leftText = left.over ? t('budgets.line.over', { amount: left.amount }) : left.amount;
  return (
    <tr className="align-top">
      <th scope="row" className="px-4 py-2.5 font-medium text-content">
        <span className="block">{line.name}</span>
        <span className="block text-xs font-normal text-muted sm:hidden">
          {t('budgets.line.folded', {
            committed: money(line.committedMinor),
            paid: money(line.paidMinor),
          })}
        </span>
        <span
          className={`block text-xs font-normal sm:hidden ${left.over ? 'text-danger-soft' : 'text-muted'}`}
        >
          {left.over ? leftText : t('budgets.line.leftFolded', { amount: left.amount })}
        </span>
        {line.waitingMinor > 0 ? (
          <span className="block text-xs font-normal text-faint">
            {t('budgets.line.waiting', { amount: money(line.waitingMinor) })}
          </span>
        ) : null}
        {line.otherCurrency > 0 ? (
          <span className="block text-xs font-normal text-faint">
            {plural('budgets.otherCurrency', line.otherCurrency)}
          </span>
        ) : null}
        {line.requests ? <LineRequests workspaceId={workspaceId} line={line} /> : null}
      </th>
      <td className="px-4 py-2.5 text-right tabular-nums text-content">
        {money(line.plannedMinor)}
      </td>
      <td className="hidden px-4 py-2.5 text-right tabular-nums text-content sm:table-cell">
        {money(line.committedMinor)}
      </td>
      <td className="hidden px-4 py-2.5 text-right tabular-nums text-content sm:table-cell">
        {money(line.paidMinor)}
      </td>
      <td
        className={`hidden px-4 py-2.5 text-right tabular-nums sm:table-cell ${left.over ? 'text-danger-soft' : 'text-content'}`}
      >
        {leftText}
      </td>
    </tr>
  );
}

function IncomeRow({ line, currency }: { line: BudgetLine; currency: string }) {
  const { t, plural, locale } = useT();
  const money = (minor: number) => formatAmount(minor, currency, locale);
  const collected = collectedWords(line, t, plural, money);
  return (
    <tr className="align-top">
      <th scope="row" className="px-4 py-2.5 font-medium text-content">
        <span className="block">{line.name}</span>
        <span className="block text-xs font-normal text-muted">
          {line.dues ? t('budgets.line.dues', { name: line.dues.name }) : t('budgets.line.noDues')}
        </span>
        <span className="block text-xs font-normal text-muted sm:hidden">
          {t('budgets.line.collectedFolded', { amount: collected })}
        </span>
      </th>
      <td className="px-4 py-2.5 text-right tabular-nums text-content">
        {money(line.plannedMinor)}
      </td>
      <td className="hidden px-4 py-2.5 text-right tabular-nums text-content sm:table-cell">
        {collected}
      </td>
    </tr>
  );
}

type Say = ReturnType<typeof useT>['t'];
type Plural = ReturnType<typeof useT>['plural'];

/** What an income line collected from paid dues, that another currency is not counted, or that nothing is linked. */
function collectedWords(line: BudgetLine, t: Say, plural: Plural, money: (n: number) => string) {
  if (!line.dues) return t('budgets.line.notLinked');
  if (line.dues.collectedMinor === null) {
    return t('budgets.line.duesOtherCurrency', { currency: line.dues.currency });
  }
  return `${money(line.dues.collectedMinor)} (${plural('budgets.line.duesPaid', line.dues.paidCount)})`;
}

/** For an owner or admin: the requests counted on a line, each opening its page. */
function LineRequests({ workspaceId, line }: { workspaceId: string; line: BudgetLine }) {
  const { t, plural } = useT();
  const requests = line.requests ?? [];
  if (requests.length === 0) {
    return (
      <span className="mt-1 block text-xs font-normal text-faint">{t('budgets.line.none')}</span>
    );
  }
  return (
    <details className="mt-1 text-xs font-normal">
      <summary className="inline-flex min-h-6 cursor-pointer items-center rounded text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {plural('budgets.line.requests', requests.length)}
      </summary>
      <RequestList workspaceId={workspaceId} requests={requests} />
    </details>
  );
}

/** Requests as a short list: purpose linking to its page, amount, where it stands and its day. */
export function RequestList({
  workspaceId,
  requests,
  after,
}: {
  workspaceId: string;
  requests: readonly CountedRequest[];
  after?: (request: CountedRequest) => ReactNode;
}) {
  const { t, locale } = useT();
  const today = localDayOf(new Date());
  return (
    <ul className="mt-1.5 space-y-1.5">
      {requests.map((request) => (
        <li key={request.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <span className="min-w-0 flex-1">
            <Link
              href={`/workspaces/${workspaceId}/seats/reimbursements/${request.id}`}
              className="text-content underline-offset-2 hover:underline"
            >
              {request.purpose}
            </Link>
            <span className="block text-muted">
              {formatAmount(request.amountMinor, request.currency, locale)} ·{' '}
              {t(STATE_LABELS[request.state])} · {dayWords(request.spentOn, today, locale)}
            </span>
          </span>
          {after ? after(request) : null}
        </li>
      ))}
    </ul>
  );
}
