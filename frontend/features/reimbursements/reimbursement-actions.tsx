'use client';

import { formatAmount, REIMBURSEMENT_REASON_MAX } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { LineHeadroom } from '../budgets/line-headroom.tsx';
import { errorId, FIELD, Field } from './field.tsx';
import { dayAfter, localDayOf } from './reimbursement-model.ts';
import { type ReimbursementDetail as Detail, useRequestActions } from './use-reimbursements.ts';

/** The first error among these changes, as the server said it. */
function firstError(...mutations: { error: Error | null }[]): string | null {
  return mutations.find((mutation) => mutation.error)?.error?.message ?? null;
}

/**
 * What the requester may do now: change it, submit it (with a receipt),
 * or withdraw it before it is approved.
 */
export function RequesterActions({
  workspaceId,
  request,
  editing,
  onEdit,
}: {
  workspaceId: string;
  request: Detail;
  editing: boolean;
  onEdit: () => void;
}) {
  const { t } = useT();
  const actions = useRequestActions(workspaceId, request.id);
  const { may } = request;
  if (!may.edit && !may.withdraw) return null;
  const error = firstError(actions.submit, actions.withdraw);
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {may.edit && !editing ? <Button onClick={onEdit}>{t('reimburse.edit')}</Button> : null}
        {may.edit ? (
          <Button
            variant="primary"
            disabled={!may.submit || actions.submit.isPending}
            onClick={() => actions.submit.mutate()}
          >
            {t(request.state === 'sent_back' ? 'reimburse.resubmit' : 'reimburse.submit')}
          </Button>
        ) : null}
        {may.withdraw ? (
          <Button
            variant="danger"
            disabled={actions.withdraw.isPending}
            onClick={() => actions.withdraw.mutate()}
          >
            {t('reimburse.withdraw')}
          </Button>
        ) : null}
      </div>
      {may.edit && !may.submit ? (
        <p className="text-xs text-faint">{t('reimburse.needsReceipt')}</p>
      ) : null}
      {error ? <InlineError>{error}</InlineError> : null}
    </section>
  );
}

/**
 * What an approver may do now: approve the amount shown or send it back
 * with a reason, as the step's seat; or, for the paying seat, record the
 * day it was paid, which moves no money.
 */
export function ApproverActions({
  workspaceId,
  request,
}: {
  workspaceId: string;
  request: Detail;
}) {
  if (request.may.decide) return <Decide workspaceId={workspaceId} request={request} />;
  if (request.may.pay) return <Pay workspaceId={workspaceId} request={request} />;
  return null;
}

function Decide({ workspaceId, request }: { workspaceId: string; request: Detail }) {
  const { t, locale } = useT();
  const id = useId();
  const actions = useRequestActions(workspaceId, request.id);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const amount = formatAmount(request.amountMinor, request.currency, locale);
  const sendBack = (event: FormEvent) => {
    event.preventDefault();
    setMissing(!reason.trim());
    if (reason.trim() && !actions.sendBack.isPending) actions.sendBack.mutate(reason.trim());
  };
  const error = firstError(actions.approve, actions.sendBack);
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
        {t('reimburse.decide.title')}
      </h2>
      <LineHeadroom workspaceId={workspaceId} request={request} />
      <Button
        variant="primary"
        disabled={actions.approve.isPending}
        onClick={() =>
          actions.approve.mutate({ amountMinor: request.amountMinor, currency: request.currency })
        }
      >
        {t('reimburse.decide.approve', { amount })}
      </Button>
      <form noValidate onSubmit={sendBack} className="space-y-2">
        <Field
          label={t('reimburse.decide.reason')}
          id={`${id}-reason`}
          error={missing ? t('reimburse.decide.reasonMissing') : null}
        >
          <textarea
            id={`${id}-reason`}
            rows={2}
            maxLength={REIMBURSEMENT_REASON_MAX}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={missing}
            aria-describedby={missing ? errorId(`${id}-reason`) : undefined}
            className={FIELD}
          />
        </Field>
        <Button type="submit" disabled={actions.sendBack.isPending}>
          {t('reimburse.decide.sendBack')}
        </Button>
      </form>
      {error ? <InlineError>{error}</InlineError> : null}
    </section>
  );
}

function Pay({ workspaceId, request }: { workspaceId: string; request: Detail }) {
  const { t } = useT();
  const id = useId();
  const actions = useRequestActions(workspaceId, request.id);
  const today = localDayOf(new Date());
  const [paidOn, setPaidOn] = useState(today);
  const pay = (event: FormEvent) => {
    event.preventDefault();
    if (paidOn && !actions.markPaid.isPending) actions.markPaid.mutate(paidOn);
  };
  return (
    <form
      noValidate
      onSubmit={pay}
      aria-labelledby={`${id}-title`}
      className="space-y-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
        {t('reimburse.pay.title')}
      </h2>
      <p className="text-xs text-muted">{t('reimburse.pay.lead')}</p>
      <Field label={t('reimburse.pay.day')} id={`${id}-day`} className="max-w-56">
        <input
          id={`${id}-day`}
          type="date"
          required
          max={dayAfter(today)}
          value={paidOn}
          onChange={(event) => setPaidOn(event.target.value)}
          className={FIELD}
        />
      </Field>
      <Button type="submit" variant="primary" disabled={!paidOn || actions.markPaid.isPending}>
        {t('reimburse.pay.mark')}
      </Button>
      {actions.markPaid.error ? <InlineError>{actions.markPaid.error.message}</InlineError> : null}
    </form>
  );
}
