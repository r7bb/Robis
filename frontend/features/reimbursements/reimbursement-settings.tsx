'use client';

import {
  REIMBURSEMENT_CHAIN_MAX,
  REIMBURSEMENT_CURRENCIES,
  type ReimbursementCurrency,
} from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { seatsToGive } from '../seats/seat-model.ts';
import { useSeats } from '../seats/use-seats.ts';
import { FIELD, Field } from './field.tsx';
import {
  type ReimbursementSettings,
  useReimbursementSettings,
  useSaveReimbursementSettings,
} from './use-reimbursements.ts';

/** The chain with one seat moved up or down a place. */
function moved(ids: readonly string[], index: number, by: -1 | 1): string[] {
  const next = [...ids];
  const [seat] = next.splice(index, 1);
  next.splice(index + by, 0, seat!);
  return next;
}

/**
 * Who approves the group's spending, for an owner or admin: the seats in
 * order (at most five; the first also records requests paid) and the
 * currency a request starts in. Requests already on their way keep the
 * chain they were submitted with.
 */
export function ReimbursementSettingsEditor({ workspaceId }: { workspaceId: string }) {
  const settings = useReimbursementSettings(workspaceId);
  if (!settings.data) return null;
  return <Editor workspaceId={workspaceId} saved={settings.data} />;
}

function Editor({ workspaceId, saved }: { workspaceId: string; saved: ReimbursementSettings }) {
  const { t, locale } = useT();
  const id = useId();
  const seats = useSeats(workspaceId);
  const save = useSaveReimbursementSettings(workspaceId);
  const [chain, setChain] = useState<string[]>(saved.chain.map((seat) => seat.seatId));
  const [currency, setCurrency] = useState<ReimbursementCurrency>(saved.currency);
  const [problem, setProblem] = useState(false);
  const choices = seatsToGive(seats.data?.seats ?? [], locale);
  const nameOf = (seatId: string) =>
    choices.find((seat) => seat.id === seatId)?.name ??
    saved.chain.find((seat) => seat.seatId === seatId)?.name ??
    '';
  const free = choices.filter((seat) => !chain.includes(seat.id));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(chain.length === 0);
    if (chain.length === 0 || save.isPending) return;
    save.mutate({ seatIds: chain, currency });
  };

  return (
    <form onSubmit={submit} aria-labelledby={`${id}-title`} className="space-y-4">
      <div>
        <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
          {t('reimburse.settings.title')}
        </h2>
        <p className="mt-1 max-w-[60ch] text-pretty text-xs text-muted">
          {t(saved.isDefault ? 'reimburse.settings.leadDefault' : 'reimburse.settings.lead')}
        </p>
      </div>
      <ol className="space-y-1.5">
        {chain.map((seatId, index) => (
          <li
            key={seatId}
            className="flex flex-wrap items-center gap-2 rounded-md border border-line/60 bg-surface px-3 py-2 text-sm"
          >
            <span className="tabular-nums text-faint">{index + 1}.</span>
            <span className="min-w-0 flex-1 text-content">
              {nameOf(seatId)}
              {index === 0 ? (
                <span className="text-xs text-muted"> · {t('reimburse.settings.pays')}</span>
              ) : null}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={index === 0}
              aria-label={t('reimburse.settings.upNamed', { name: nameOf(seatId) })}
              onClick={() => setChain(moved(chain, index, -1))}
            >
              {t('reimburse.settings.up')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={index === chain.length - 1}
              aria-label={t('reimburse.settings.downNamed', { name: nameOf(seatId) })}
              onClick={() => setChain(moved(chain, index, 1))}
            >
              {t('reimburse.settings.down')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('reimburse.settings.removeNamed', { name: nameOf(seatId) })}
              onClick={() => setChain(chain.filter((other) => other !== seatId))}
            >
              {t('reimburse.settings.remove')}
            </Button>
          </li>
        ))}
      </ol>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={t('reimburse.settings.add')}
          id={`${id}-add`}
          error={problem ? t('reimburse.settings.noneChosen') : null}
        >
          <select
            id={`${id}-add`}
            value=""
            disabled={chain.length >= REIMBURSEMENT_CHAIN_MAX || free.length === 0}
            onChange={(event) => {
              if (event.target.value) setChain([...chain, event.target.value]);
            }}
            className={FIELD}
          >
            <option value="">{t('reimburse.settings.pick')}</option>
            {free.map((seat) => (
              <option key={seat.id} value={seat.id}>
                {seat.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('reimburse.settings.currency')} id={`${id}-currency`}>
          <select
            id={`${id}-currency`}
            value={currency}
            onChange={(event) => setCurrency(event.target.value as ReimbursementCurrency)}
            className={FIELD}
          >
            {REIMBURSEMENT_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {save.isError ? <InlineError>{save.error.message}</InlineError> : null}
      {save.isSuccess ? (
        <p role="status" className="text-xs text-muted">
          {t('reimburse.settings.saved')}
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={save.isPending}>
        {t(save.isPending ? 'reimburse.settings.saving' : 'reimburse.settings.save')}
      </Button>
    </form>
  );
}
