'use client';

import {
  DUES_NAME_MAX,
  DUES_PERIODS_MAX,
  minorToDecimal,
  parseAmount,
  REIMBURSEMENT_CURRENCIES,
  type ReimbursementCurrency,
} from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { errorId, FIELD, Field } from '../reimbursements/field.tsx';
import { useReimbursementSettings } from '../reimbursements/use-reimbursements.ts';
import { type DuesPeriod, type PeriodBody, useSavePeriod } from './use-dues.ts';

type Draft = { name: string; amount: string; currency: ReimbursementCurrency | ''; dueOn: string };
type Problems = Partial<Record<'name' | 'amount', MessageKey>>;

/** What is wrong with the form, by field; the body to send when nothing is. */
function check(draft: Draft, defaultCurrency: ReimbursementCurrency) {
  const problems: Problems = {};
  if (!draft.name.trim()) problems.name = 'dues.form.nameMissing';
  const amountMinor = parseAmount(draft.amount);
  if (amountMinor === null) problems.amount = 'dues.form.amountBad';
  const body: PeriodBody | null =
    Object.keys(problems).length === 0 && amountMinor !== null
      ? {
          name: draft.name.trim(),
          amountMinor,
          currency: draft.currency || defaultCurrency,
          dueOn: draft.dueOn || null,
        }
      : null;
  return { problems, body };
}

function submitLabel(editing: boolean, pending: boolean): MessageKey {
  if (editing) return pending ? 'dues.form.saving' : 'dues.form.save';
  return pending ? 'dues.form.adding' : 'dues.form.add';
}

/**
 * A dues period's form, for whoever keeps the record: its name, the amount
 * each member owes and its currency (the reimbursement currency to start
 * with), and the day it is due if there is one. New, or changing `period`.
 */
export function PeriodForm({
  workspaceId,
  period,
  onDone,
}: {
  workspaceId: string;
  period?: DuesPeriod;
  onDone: (periodId?: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  const settings = useReimbursementSettings(workspaceId);
  const defaultCurrency = settings.data?.currency ?? 'EUR';
  const [draft, setDraft] = useState<Draft>({
    name: period?.name ?? '',
    amount: period ? minorToDecimal(period.amountMinor) : '',
    currency: period?.currency ?? '',
    dueOn: period?.dueOn ?? '',
  });
  const [shown, setShown] = useState<Problems>({});
  const saving = useSavePeriod(workspaceId, period?.id);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saving.isPending) return;
    const { problems, body } = check(draft, defaultCurrency);
    setShown(problems);
    if (body) saving.mutate(body, { onSuccess: (saved) => onDone(saved.period.id) });
  };
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const problem = (field: keyof Problems) => (shown[field] ? t(shown[field]) : null);
  const invalid = (field: keyof Problems) => ({
    'aria-invalid': Boolean(shown[field]),
    'aria-describedby': shown[field] ? errorId(`${id}-${field}`) : undefined,
  });
  const failed =
    saving.error instanceof ApiError && saving.error.code === 'too_many'
      ? t('dues.form.tooMany', { n: DUES_PERIODS_MAX })
      : t('dues.form.failed');

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={period ? t('dues.form.editLabel') : t('dues.form.newLabel')}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <Field label={t('dues.form.name')} id={`${id}-name`} error={problem('name')}>
        <input
          id={`${id}-name`}
          maxLength={DUES_NAME_MAX}
          value={draft.name}
          placeholder={t('dues.form.namePlaceholder')}
          onChange={(event) => set({ name: event.target.value })}
          className={FIELD}
          {...invalid('name')}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('dues.form.amount')} id={`${id}-amount`} error={problem('amount')}>
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            autoComplete="off"
            value={draft.amount}
            placeholder="15.00"
            onChange={(event) => set({ amount: event.target.value })}
            className={`${FIELD} tabular-nums`}
            {...invalid('amount')}
          />
        </Field>
        <Field label={t('dues.form.currency')} id={`${id}-currency`}>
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
        <Field label={t('dues.form.dueOn')} id={`${id}-dueOn`}>
          <input
            id={`${id}-dueOn`}
            type="date"
            value={draft.dueOn}
            onChange={(event) => set({ dueOn: event.target.value })}
            className={FIELD}
          />
        </Field>
      </div>
      {saving.isError ? <InlineError>{failed}</InlineError> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving.isPending}>
          {t(submitLabel(Boolean(period), saving.isPending))}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          {t('dues.form.cancel')}
        </Button>
      </div>
    </form>
  );
}
