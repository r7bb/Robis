'use client';

import { formatAmount } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { BASE_URL } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { BudgetLinePicker } from '../budgets/budget-line-picker.tsx';
import { ApproverActions, RequesterActions } from './reimbursement-actions.tsx';
import { ReimbursementForm } from './reimbursement-form.tsx';
import { factsOf } from './reimbursement-list.tsx';
import { dayWords, localDayOf, receiptProblem, statusLine } from './reimbursement-model.ts';
import {
  type ReimbursementDetail as Detail,
  useReimbursement,
  useRequestActions,
} from './use-reimbursements.ts';

/**
 * Whether the page was opened just after filing that did not go through
 * in full (`?unsent=1`): read once mounted, so the server and the first
 * render agree.
 */
function useUnsent(): boolean {
  const [unsent, setUnsent] = useState(false);
  useEffect(() => {
    setUnsent(new URLSearchParams(window.location.search).get('unsent') === '1');
  }, []);
  return unsent;
}

/**
 * One reimbursement request's page: where it stands, what it was for and
 * how much, its receipts, each approving seat's step, and what the reader
 * may do now (`may`), whether they asked for it, decide a step of it or
 * record it paid.
 */
export function ReimbursementDetailView({
  workspaceId,
  requestId,
}: {
  workspaceId: string;
  requestId: string;
}) {
  const { t } = useT();
  const found = useReimbursement(workspaceId, requestId);
  const unsent = useUnsent();
  const [editing, setEditing] = useState(false);
  if (found.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('reimburse.oneFailed')}
      </p>
    );
  }
  if (found.isPending) {
    return (
      <div aria-hidden="true" className="h-40 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  const { request } = found.data;
  return (
    <div className="space-y-6">
      <Link
        href={`/workspaces/${workspaceId}/seats/reimbursements`}
        className="text-sm text-muted underline-offset-2 hover:text-content hover:underline"
      >
        {t('reimburse.back')}
      </Link>
      {unsent && request.state === 'draft' ? (
        <InlineError>{t('reimburse.unsent')}</InlineError>
      ) : null}
      {editing ? (
        <ReimbursementForm
          workspaceId={workspaceId}
          request={request}
          onDone={() => setEditing(false)}
        />
      ) : (
        <Summary request={request} />
      )}
      {editing ? null : <BudgetLinePicker workspaceId={workspaceId} request={request} />}
      <Receipts workspaceId={workspaceId} request={request} />
      <Steps request={request} />
      <RequesterActions
        workspaceId={workspaceId}
        request={request}
        editing={editing}
        onEdit={() => setEditing(true)}
      />
      <ApproverActions workspaceId={workspaceId} request={request} />
    </div>
  );
}

function Summary({ request }: { request: Detail }) {
  const { t, locale } = useT();
  const me = useQuery(meQuery());
  const today = localDayOf(new Date());
  const mine = request.requester.id === me.data?.user.id;
  return (
    <section className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
      <p className="text-sm font-medium text-accent-soft" role="status">
        {statusLine(factsOf(request), { mine, today, locale })}
      </p>
      <h2 className="mt-2 text-balance text-lg font-semibold text-content">{request.purpose}</h2>
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="text-faint">{t('reimburse.amount')}</dt>
        <dd className="tabular-nums text-content">
          {formatAmount(request.amountMinor, request.currency, locale)}
        </dd>
        <dt className="text-faint">{t('reimburse.spentOn')}</dt>
        <dd className="text-content">{dayWords(request.spentOn, today, locale)}</dd>
        <dt className="text-faint">{t('reimburse.requester')}</dt>
        <dd className="text-content">{request.requester.name ?? t('reimburse.formerMember')}</dd>
      </dl>
      {request.sentBackReason ? (
        <p className="mt-3 rounded-md border border-line/60 bg-surface px-3 py-2 text-sm text-content">
          <span className="text-muted">{t('reimburse.reasonGiven')} </span>
          {request.sentBackReason}
        </p>
      ) : null}
    </section>
  );
}

/** The receipts, each opened from the API's own route; for the requester, add or take off. */
function Receipts({ workspaceId, request }: { workspaceId: string; request: Detail }) {
  const { t } = useT();
  const id = useId();
  const actions = useRequestActions(workspaceId, request.id);
  const [problem, setProblem] = useState<string | null>(null);
  const pick = (file: File | undefined) => {
    if (!file) return;
    const bad = receiptProblem(file);
    setProblem(bad ? t(bad) : null);
    if (!bad) actions.addReceipt.mutate(file);
  };
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-2">
      <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
        {t('reimburse.receipts')}
      </h2>
      {request.receipts.length === 0 ? (
        <p className="text-sm text-muted">{t('reimburse.noReceipts')}</p>
      ) : (
        <ul className="space-y-1.5">
          {request.receipts.map((receipt, index) => (
            <li key={receipt.id} className="flex flex-wrap items-center gap-2 text-sm">
              <a
                href={`${BASE_URL}${receipt.url}`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 truncate text-content underline-offset-2 hover:underline"
              >
                {receipt.name ?? t('reimburse.receiptImage', { n: index + 1 })}
              </a>
              {request.may.edit ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={actions.removeReceipt.isPending}
                  onClick={() => actions.removeReceipt.mutate(receipt.id)}
                >
                  {t('reimburse.removeReceipt')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {request.may.edit ? (
        <div>
          <label htmlFor={`${id}-add`} className="mb-1 block text-xs font-medium text-muted">
            {t('reimburse.addReceipt')}
          </label>
          <input
            id={`${id}-add`}
            type="file"
            accept="image/*,application/pdf"
            disabled={actions.addReceipt.isPending}
            onChange={(event) => {
              pick(event.target.files?.[0]);
              event.target.value = '';
            }}
            className="block w-full text-sm text-muted file:mr-3 file:rounded file:border file:border-line file:bg-raised file:px-2.5 file:py-1 file:text-sm file:text-content"
          />
        </div>
      ) : null}
      {problem ? <InlineError>{problem}</InlineError> : null}
      {actions.addReceipt.isError ? (
        <InlineError>{actions.addReceipt.error.message}</InlineError>
      ) : null}
    </section>
  );
}

type Step = Detail['steps'][number];
type Say = ReturnType<typeof useT>['t'];

/**
 * What a step says: decided by whom and when, waiting on whom, or still to
 * come. A waiting step with no holder named waits on the owners and admins:
 * nobody holds the seat, or its holder filed the request or approved an
 * earlier step.
 */
function stepLine(step: Step, current: boolean, on: string, t: Say): string {
  const by = step.decidedBy?.name ?? t('reimburse.formerMember');
  if (step.decision === 'approved') return t('reimburse.step.approved', { name: by, day: on });
  if (step.decision === 'sent_back') return t('reimburse.step.sentBack', { name: by, day: on });
  if (!current) return t('reimburse.step.later');
  return step.holder
    ? t('reimburse.step.waitingOn', { name: step.holder.name ?? t('reimburse.formerMember') })
    : t('reimburse.step.nobody');
}

/** Each approving seat's step of the latest round, in order, with who decided and why. */
function Steps({ request }: { request: Detail }) {
  const { t, locale } = useT();
  const id = useId();
  const today = localDayOf(new Date());
  if (request.steps.length === 0) return null;
  const waiting =
    request.state === 'submitted' ? request.steps.find((step) => !step.decision) : undefined;
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-2">
      <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
        {t('reimburse.steps')}
      </h2>
      <ol className="space-y-1.5">
        {request.steps.map((step) => {
          const on = step.decidedAt
            ? dayWords(localDayOf(new Date(step.decidedAt)), today, locale)
            : '';
          return (
            <li
              key={step.position}
              className="rounded-md border border-line/60 bg-surface px-3 py-2 text-sm"
            >
              <span className="font-medium text-content">{step.seatName}</span>
              <span className="text-muted"> · {stepLine(step, step === waiting, on, t)}</span>
              {step.reason ? <p className="mt-1 text-xs text-muted">{step.reason}</p> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
