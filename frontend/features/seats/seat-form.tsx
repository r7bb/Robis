'use client';

import {
  contracts,
  SEAT_DESCRIPTION_MAX,
  SEAT_DUTIES_MAX,
  SEAT_LIMIT_YEARS_MAX,
  SEAT_LIMIT_YEARS_MIN,
  SEAT_NAME_MAX,
  SEAT_TERM_MONTHS_DEFAULT,
  SEAT_TERM_MONTHS_MAX,
  seatPath,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { seatsKey } from './use-seats.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';

/** A seat's words as the form holds them. */
export type SeatDraft = {
  name: string;
  description: string;
  duties: string;
  voting: boolean;
  termMonths: number;
  /** The most years in a row, as typed: blank for no limit. */
  limitYears: string;
};

const EMPTY: SeatDraft = {
  name: '',
  description: '',
  duties: '',
  voting: false,
  termMonths: SEAT_TERM_MONTHS_DEFAULT,
  limitYears: '',
};

/** What went wrong, in words: a name another seat has, or anything else. */
function failure(error: unknown): MessageKey {
  return error instanceof ApiError && error.code === 'name_taken'
    ? 'seats.form.taken'
    : 'seats.form.failed';
}

/** The fields a seat is made or changed with. */
function SeatFields({
  draft,
  onChange,
}: {
  draft: SeatDraft;
  onChange: (next: SeatDraft) => void;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <>
      <div>
        <label htmlFor={`${id}-name`} className={LABEL}>
          {t('seats.form.name')}
        </label>
        <input
          id={`${id}-name`}
          required
          maxLength={SEAT_NAME_MAX}
          value={draft.name}
          placeholder={t('seats.form.namePlaceholder')}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-description`} className={LABEL}>
          {t('seat.description')}
        </label>
        <textarea
          id={`${id}-description`}
          rows={2}
          maxLength={SEAT_DESCRIPTION_MAX}
          value={draft.description}
          onChange={(event) => onChange({ ...draft, description: event.target.value })}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-duties`} className={LABEL}>
          {t('seat.duties')}
        </label>
        <textarea
          id={`${id}-duties`}
          rows={4}
          maxLength={SEAT_DUTIES_MAX}
          value={draft.duties}
          onChange={(event) => onChange({ ...draft, duties: event.target.value })}
          className={FIELD}
        />
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="w-40">
          <label htmlFor={`${id}-months`} className={LABEL}>
            {t('seats.form.termMonths')}
          </label>
          <input
            id={`${id}-months`}
            type="number"
            required
            min={1}
            max={SEAT_TERM_MONTHS_MAX}
            value={draft.termMonths}
            onChange={(event) => onChange({ ...draft, termMonths: Number(event.target.value) })}
            className={FIELD}
          />
        </div>
        <div className="w-40">
          <label htmlFor={`${id}-limit`} className={LABEL}>
            {t('seats.form.limitYears')}
          </label>
          <input
            id={`${id}-limit`}
            type="number"
            inputMode="numeric"
            min={SEAT_LIMIT_YEARS_MIN}
            max={SEAT_LIMIT_YEARS_MAX}
            step={1}
            value={draft.limitYears}
            aria-describedby={`${id}-limit-hint`}
            onChange={(event) => onChange({ ...draft, limitYears: event.target.value })}
            className={FIELD}
          />
        </div>
        <label className="inline-flex min-h-10 items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            checked={draft.voting}
            onChange={(event) => onChange({ ...draft, voting: event.target.checked })}
            className="size-4 accent-accent"
          />
          {t('seats.form.voting')}
        </label>
      </div>
      <p id={`${id}-limit-hint`} className="-mt-1 text-pretty text-xs leading-relaxed text-muted">
        {t('seats.form.limitYearsHint')}
      </p>
    </>
  );
}

/** The body the API takes: blank words are none. */
const bodyOf = (draft: SeatDraft) => ({
  name: draft.name,
  description: draft.description.trim() || null,
  duties: draft.duties.trim() || null,
  voting: draft.voting,
  termMonths: draft.termMonths,
  limitYears: draft.limitYears.trim() === '' ? null : Number(draft.limitYears),
});

/** Add a seat (admins and owners); its page opens, with the binder made for it. */
export function NewSeatForm({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SeatDraft>(EMPTY);
  const add = useMutation({
    mutationFn: () =>
      call(contracts['seats.create'], { params: { workspaceId }, body: bodyOf(draft) }),
    onSuccess: async ({ seat }) => {
      await queryClient.invalidateQueries({ queryKey: seatsKey(workspaceId) });
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
      router.push(seatPath(workspaceId, seat.id));
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!add.isPending) add.mutate();
  };
  return (
    <form
      onSubmit={submit}
      aria-label={t('seats.new')}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <SeatFields draft={draft} onChange={setDraft} />
      <p className="text-pretty text-xs leading-relaxed text-muted">{t('seats.form.binderNote')}</p>
      {add.isError ? <InlineError>{t(failure(add.error))}</InlineError> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={add.isPending}>
          {add.isPending ? t('seats.form.adding') : t('seats.form.add')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('seats.form.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** Change a seat's words, whether it votes, its usual term, or its limit of years in a row. */
export function EditSeatForm({
  workspaceId,
  seatId,
  saved,
  onDone,
}: {
  workspaceId: string;
  seatId: string;
  saved: SeatDraft;
  onDone: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SeatDraft>(saved);
  const save = useMutation({
    mutationFn: () =>
      call(contracts['seats.update'], { params: { workspaceId, seatId }, body: bodyOf(draft) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: seatsKey(workspaceId) });
      onDone();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!save.isPending) save.mutate();
  };
  return (
    <form onSubmit={submit} aria-label={t('seat.edit')} className="mt-5 space-y-4">
      <SeatFields draft={draft} onChange={setDraft} />
      {save.isError ? <InlineError>{t(failure(save.error))}</InlineError> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? t('seat.saving') : t('seat.save')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('seats.form.cancel')}
        </Button>
      </div>
    </form>
  );
}
