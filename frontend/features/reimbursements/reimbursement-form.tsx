'use client';

import {
  minorToDecimal,
  parseAmount,
  REIMBURSEMENT_CURRENCIES,
  REIMBURSEMENT_PURPOSE_MAX,
  REIMBURSEMENT_RECEIPTS_MAX,
  type ReimbursementCurrency,
} from '@robis/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { BudgetLineSelect, useHasBudgetLines } from '../budgets/budget-line-select.tsx';
import { ChosenReceipts } from './chosen-receipts.tsx';
import { errorId, FIELD, Field } from './field.tsx';
import { addReceipts, dayAfter, localDayOf, receiptProblem } from './reimbursement-model.ts';
import {
  type ReimbursementBody,
  type ReimbursementDetail,
  useFileRequest,
  useReimbursementSettings,
  useRequestActions,
} from './use-reimbursements.ts';

type Draft = {
  purpose: string;
  amount: string;
  currency: ReimbursementCurrency | '';
  spentOn: string;
};
type Problems = Partial<Record<keyof Draft | 'receipts', MessageKey>>;

/** What is wrong with the form, by field; the body to send when nothing is. */
function check(draft: Draft, receipts: File[] | null, defaultCurrency: ReimbursementCurrency) {
  const problems: Problems = {};
  if (!draft.purpose.trim()) problems.purpose = 'reimburse.form.purposeMissing';
  const amountMinor = parseAmount(draft.amount);
  if (amountMinor === null) problems.amount = 'reimburse.form.amountBad';
  if (!draft.spentOn) problems.spentOn = 'reimburse.form.dayMissing';
  if (receipts !== null) {
    if (receipts.length === 0) problems.receipts = 'reimburse.form.receiptMissing';
    else if (receipts.length > REIMBURSEMENT_RECEIPTS_MAX) {
      problems.receipts = 'reimburse.form.receiptTooMany';
    } else {
      const bad = receipts.map(receiptProblem).find((problem) => problem !== null);
      if (bad) problems.receipts = bad;
    }
  }
  const body: ReimbursementBody | null =
    Object.keys(problems).length === 0 && amountMinor !== null
      ? {
          purpose: draft.purpose.trim(),
          amountMinor,
          currency: draft.currency || defaultCurrency,
          spentOn: draft.spentOn,
        }
      : null;
  return { problems, body };
}

/** The submit button's words: saving a change, or filing a new request. */
function submitLabel(editing: boolean, pending: boolean): MessageKey {
  if (editing) return pending ? 'reimburse.form.saving' : 'reimburse.form.save';
  return pending ? 'reimburse.form.filing' : 'reimburse.form.file';
}

/**
 * A reimbursement request's form: what it was for, the amount, its
 * currency and the day spent, labels above and errors below each field.
 * New, it takes the receipts too (no receipt, no request) and files the
 * request in one go; given a request, it changes that draft or request
 * sent back, whose receipts are kept on its own page.
 */
export function ReimbursementForm({
  workspaceId,
  request,
  onDone,
}: {
  workspaceId: string;
  request?: ReimbursementDetail;
  onDone: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const router = useRouter();
  const settings = useReimbursementSettings(workspaceId);
  const defaultCurrency = settings.data?.currency ?? 'EUR';
  const today = localDayOf(new Date());
  // A new request starts on today, the day most receipts are from.
  const [draft, setDraft] = useState<Draft>({
    purpose: request?.purpose ?? '',
    amount: request ? minorToDecimal(request.amountMinor) : '',
    currency: request?.currency ?? '',
    spentOn: request?.spentOn ?? today,
  });
  const [receipts, setReceipts] = useState<File[]>([]);
  const [budgetLineId, setBudgetLineId] = useState('');
  const hasLines = useHasBudgetLines(workspaceId);
  const [shown, setShown] = useState<Problems>({});
  const filing = useFileRequest(workspaceId);
  const actions = useRequestActions(workspaceId, request?.id ?? '');
  const saving = request ? actions.update : filing;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saving.isPending) return;
    const { problems, body } = check(draft, request ? null : receipts, defaultCurrency);
    setShown(problems);
    if (!body) return;
    if (request) {
      actions.update.mutate(body, { onSuccess: onDone });
      return;
    }
    filing.mutate(
      { body: budgetLineId ? { ...body, budgetLineId } : body, receipts },
      {
        // Not sent in full (a receipt or the submission failed): its page says so, to finish there.
        onSuccess: ({ id: made, submitted }) =>
          router.push(
            `/workspaces/${workspaceId}/seats/reimbursements/${made}${submitted ? '' : '?unsent=1'}`,
          ),
      },
    );
  };
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const problem = (field: keyof Problems) => (shown[field] ? t(shown[field]) : null);
  const invalid = (field: keyof Problems) => ({
    'aria-invalid': Boolean(shown[field]),
    'aria-describedby': shown[field] ? errorId(`${id}-${field}`) : undefined,
  });

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={request ? t('reimburse.form.editLabel') : t('reimburse.new')}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <Field label={t('reimburse.form.purpose')} id={`${id}-purpose`} error={problem('purpose')}>
        <input
          id={`${id}-purpose`}
          maxLength={REIMBURSEMENT_PURPOSE_MAX}
          value={draft.purpose}
          placeholder={t('reimburse.form.purposePlaceholder')}
          onChange={(event) => set({ purpose: event.target.value })}
          className={FIELD}
          {...invalid('purpose')}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('reimburse.form.amount')} id={`${id}-amount`} error={problem('amount')}>
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            autoComplete="off"
            value={draft.amount}
            placeholder="12.50"
            onChange={(event) => set({ amount: event.target.value })}
            className={`${FIELD} tabular-nums`}
            {...invalid('amount')}
          />
        </Field>
        <Field label={t('reimburse.form.currency')} id={`${id}-currency`}>
          <select
            id={`${id}-currency`}
            value={draft.currency || defaultCurrency}
            onChange={(event) => set({ currency: event.target.value as ReimbursementCurrency })}
            className={FIELD}
          >
            {REIMBURSEMENT_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('reimburse.form.day')} id={`${id}-spentOn`} error={problem('spentOn')}>
          <input
            id={`${id}-spentOn`}
            type="date"
            max={dayAfter(today)}
            value={draft.spentOn}
            onChange={(event) => set({ spentOn: event.target.value })}
            className={FIELD}
            {...invalid('spentOn')}
          />
        </Field>
      </div>
      {/* A new request may name its budget line; once filed, its own page changes it. */}
      {!request && hasLines ? (
        <Field
          label={t('reimburse.budgetLine')}
          id={`${id}-budgetLine`}
          hint={t('reimburse.budgetLine.hint')}
        >
          <BudgetLineSelect
            workspaceId={workspaceId}
            id={`${id}-budgetLine`}
            value={budgetLineId}
            onChange={setBudgetLineId}
          />
        </Field>
      ) : null}
      {request ? null : (
        <Field
          label={t('reimburse.form.receipts')}
          id={`${id}-receipts`}
          error={problem('receipts')}
          hint={t('reimburse.form.receiptsHint')}
        >
          {/* The browser's own "No file chosen" is hidden (text-transparent): the
              list below says what is chosen, as the input is cleared after each pick. */}
          <input
            id={`${id}-receipts`}
            type="file"
            multiple
            accept="image/*,application/pdf"
            onChange={(event) => {
              setReceipts(addReceipts(receipts, [...(event.target.files ?? [])]));
              // Cleared, so picking the same file again after removing it still adds it.
              event.target.value = '';
            }}
            className={`${FIELD} cursor-pointer text-transparent file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:py-1 file:text-sm file:font-medium file:text-content hover:file:bg-raised`}
            {...invalid('receipts')}
          />
        </Field>
      )}
      {request ? null : (
        <ChosenReceipts
          files={receipts}
          onRemove={(index) => setReceipts(receipts.filter((_, at) => at !== index))}
        />
      )}
      {/* New requests have it just above, on the page; an edit has it here. */}
      {request ? <p className="text-xs text-faint">{t('reimburse.noMoney')}</p> : null}
      {saving.isError ? <InlineError>{saving.error.message}</InlineError> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving.isPending}>
          {t(submitLabel(Boolean(request), saving.isPending))}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('reimburse.form.cancel')}
        </Button>
      </div>
    </form>
  );
}
