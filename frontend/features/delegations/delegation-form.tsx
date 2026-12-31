'use client';

import {
  DELEGATION_LIMIT_MAX,
  DELEGATION_SOURCE_MAX,
  DELEGATION_WHAT_MAX,
  DELEGATIONS_MAX,
  type DelegationHolderKind,
} from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePeople } from '../../lib/use-people.ts';
import { useDecisions } from '../decisions/use-decisions.ts';
import { Field, INPUT } from '../meetings/meeting-form-parts.tsx';
import { useSeats } from '../seats/use-seats.ts';
import { aYearOn } from './delegation-model.ts';
import { type Delegation, type DelegationBody, useSaveDelegation } from './use-delegations.ts';

type Values = {
  what: string;
  limit: string;
  kind: DelegationHolderKind;
  seatId: string;
  userId: string;
  mayPassOn: boolean;
  decisionId: string;
  sourceText: string;
  startsOn: string;
  endsOn: string;
  reviewOn: string;
};

/** What the form starts from: the delegation as it is, or a new one from today. */
function startingValues(delegation: Delegation | undefined, today: string): Values {
  const holder = delegation?.holder;
  return {
    what: delegation?.what ?? '',
    limit: delegation?.limit ?? '',
    kind: holder?.kind ?? 'seat',
    seatId: holder?.kind === 'seat' ? (holder.seatId ?? '') : '',
    userId: holder?.kind === 'person' ? (holder.userId ?? '') : '',
    mayPassOn: delegation?.mayPassOn ?? false,
    decisionId: delegation?.decision?.id ?? '',
    sourceText: delegation?.sourceText ?? '',
    startsOn: delegation?.startsOn ?? today,
    endsOn: delegation?.endsOn ?? '',
    reviewOn: delegation?.reviewOn ?? aYearOn(today),
  };
}

/** The body the API takes: blanks as none. */
function bodyOf(values: Values): DelegationBody {
  return {
    what: values.what,
    limit: values.limit || null,
    to:
      values.kind === 'seat'
        ? { kind: 'seat', seatId: values.seatId }
        : { kind: 'person', userId: values.userId },
    mayPassOn: values.mayPassOn,
    decisionId: values.decisionId || null,
    sourceText: values.sourceText || null,
    startsOn: values.startsOn,
    endsOn: values.endsOn || null,
    reviewOn: values.reviewOn,
  };
}

/** Only what changed, so the trail names the fields someone changed and nothing else. */
function changedOf(before: DelegationBody, after: DelegationBody): Partial<DelegationBody> {
  const keys = Object.keys(after) as (keyof DelegationBody)[];
  return Object.fromEntries(
    keys
      .filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
      .map((key) => [key, after[key]]),
  );
}

/** What went wrong with a save, in words. */
function failedKey(code: string | null) {
  if (code === 'delegations_full') return 'delegations.form.full' as const;
  if (code === 'bad_decision') return 'delegations.form.badDecision' as const;
  if (code === 'bad_seat') return 'delegations.form.badSeat' as const;
  if (code === 'bad_person') return 'delegations.form.badPerson' as const;
  if (code === 'delegation_ended') return 'delegations.form.ended' as const;
  return 'delegations.form.failed' as const;
}

/** The submit button's words, while saving or not. */
function submitKey(editing: boolean, saving: boolean) {
  if (editing)
    return saving ? ('delegations.form.saving' as const) : ('delegations.form.save' as const);
  return saving ? ('delegations.form.adding' as const) : ('delegations.form.add' as const);
}

/** What is still missing before it can be saved, in words, or null. */
function missingKey(values: Values) {
  if (values.what.trim() === '') return 'delegations.form.whatNeeded' as const;
  if (values.kind === 'seat' && !values.seatId) return 'delegations.form.seatNeeded' as const;
  if (values.kind === 'person' && !values.userId) return 'delegations.form.personNeeded' as const;
  if (!values.startsOn || !values.reviewOn) return 'delegations.form.daysNeeded' as const;
  if (values.endsOn && values.endsOn < values.startsOn)
    return 'delegations.form.endBeforeStart' as const;
  return null;
}

/**
 * Add a delegation, or change one: what is delegated and up to what, to a
 * seat or a person, whether it may be passed on, its source (a decision,
 * words, or both), and its days.
 */
export function DelegationForm({
  workspaceId,
  delegation,
  today,
  onDone,
}: {
  workspaceId: string;
  /** The delegation to change; a new one when not given. */
  delegation?: Delegation;
  today: string;
  onDone: () => void;
}) {
  const { t } = useT();
  const [values, setValues] = useState<Values>(() => startingValues(delegation, today));
  const [tried, setTried] = useState(false);
  const save = useSaveDelegation(workspaceId, delegation?.id);
  const set = (change: Partial<Values>) => setValues((now) => ({ ...now, ...change }));
  const editing = Boolean(delegation);
  const missing = missingKey(values);

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (save.isPending || missing) return;
    const body = bodyOf(values);
    const sent = delegation ? changedOf(bodyOf(startingValues(delegation, today)), body) : body;
    if (Object.keys(sent).length === 0) {
      onDone();
      return;
    }
    save.mutate(sent as DelegationBody, { onSuccess: onDone });
  }

  const code = save.error instanceof ApiError ? save.error.code : null;
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={t(editing ? 'delegations.form.editLabel' : 'delegations.form.addLabel')}
      className="space-y-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <TextField
        label={t('delegations.form.what')}
        hint={t('delegations.form.whatHint')}
        value={values.what}
        max={DELEGATION_WHAT_MAX}
        onChange={(what) => set({ what })}
      />
      <TextField
        label={t('delegations.form.limit')}
        hint={t('delegations.form.limitHint')}
        value={values.limit}
        max={DELEGATION_LIMIT_MAX}
        optional
        onChange={(limit) => set({ limit })}
      />
      <HolderFields workspaceId={workspaceId} values={values} onChange={set} />
      <label className="flex items-start gap-2 text-sm text-content">
        <input
          type="checkbox"
          checked={values.mayPassOn}
          onChange={(event) => set({ mayPassOn: event.target.checked })}
          className="mt-0.5 size-4 shrink-0 accent-accent"
        />
        <span>{t('delegations.form.mayPassOn')}</span>
      </label>
      <SourceFields workspaceId={workspaceId} values={values} onChange={set} />
      <DayFields values={values} onChange={set} />
      {tried && missing ? <InlineError>{t(missing)}</InlineError> : null}
      {save.isError ? (
        <InlineError>{t(failedKey(code), { max: DELEGATIONS_MAX })}</InlineError>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line/60 pt-3">
        <Button variant="ghost" onClick={onDone}>
          {t('delegations.form.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {t(submitKey(editing, save.isPending))}
        </Button>
      </div>
    </form>
  );
}

function TextField({
  label,
  hint,
  value,
  max,
  optional = false,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  max: number;
  optional?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <Field id={id} label={label} optional={optional}>
      <input
        id={id}
        value={value}
        maxLength={max}
        placeholder={hint}
        onChange={(event) => onChange(event.target.value)}
        className={INPUT}
      />
    </Field>
  );
}

type Change = (change: Partial<Values>) => void;

/** To a seat (whoever holds it on the day) or to a person on the roster. */
function HolderFields({
  workspaceId,
  values,
  onChange,
}: {
  workspaceId: string;
  values: Values;
  onChange: Change;
}) {
  const { t } = useT();
  const pickId = useId();
  const seats = useSeats(workspaceId);
  const { list: members } = usePeople(workspaceId);
  const inUse = (seats.data?.seats ?? []).filter((seat) => seat.archivedAt === null);
  const people = members.filter((member) => member.kind === 'human' && member.role !== 'GUEST');
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-medium text-muted">{t('delegations.form.to')}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {(['seat', 'person'] as const).map((kind) => (
          <label key={kind} className="flex items-center gap-2 text-sm text-content">
            <input
              type="radio"
              name={`${pickId}-kind`}
              checked={values.kind === kind}
              onChange={() => onChange({ kind })}
              className="size-4 accent-accent"
            />
            {t(`delegations.form.to.${kind}`)}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">{t(`delegations.form.toHint.${values.kind}`)}</p>
      {values.kind === 'seat' ? (
        <Field id={pickId} label={t('delegations.form.seat')}>
          <select
            id={pickId}
            value={values.seatId}
            onChange={(event) => onChange({ seatId: event.target.value })}
            className={INPUT}
          >
            <option value="">{t('delegations.form.choose')}</option>
            {inUse.map((seat) => (
              <option key={seat.id} value={seat.id}>
                {seat.name}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <Field id={pickId} label={t('delegations.form.person')}>
          <select
            id={pickId}
            value={values.userId}
            onChange={(event) => onChange({ userId: event.target.value })}
            className={INPUT}
          >
            <option value="">{t('delegations.form.choose')}</option>
            {people.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </select>
        </Field>
      )}
    </fieldset>
  );
}

/** On whose authority: a decision in the record, words, or both. */
function SourceFields({
  workspaceId,
  values,
  onChange,
}: {
  workspaceId: string;
  values: Values;
  onChange: Change;
}) {
  const { t } = useT();
  const decisionId = useId();
  const decisions = useDecisions(workspaceId, {});
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id={decisionId} label={t('delegations.form.decision')} optional>
        <select
          id={decisionId}
          value={values.decisionId}
          onChange={(event) => onChange({ decisionId: event.target.value })}
          className={INPUT}
        >
          <option value="">{t('delegations.form.noDecision')}</option>
          {(decisions.data?.decisions ?? []).map((decision) => (
            <option key={decision.id} value={decision.id}>
              {decision.key} {decision.title}
            </option>
          ))}
        </select>
      </Field>
      <TextField
        label={t('delegations.form.sourceText')}
        hint={t('delegations.form.sourceHint')}
        value={values.sourceText}
        max={DELEGATION_SOURCE_MAX}
        optional
        onChange={(sourceText) => onChange({ sourceText })}
      />
    </div>
  );
}

function DayFields({ values, onChange }: { values: Values; onChange: Change }) {
  const { t } = useT();
  const startsId = useId();
  const endsId = useId();
  const reviewId = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field id={startsId} label={t('delegations.form.startsOn')}>
        <input
          id={startsId}
          type="date"
          required
          value={values.startsOn}
          onChange={(event) => onChange({ startsOn: event.target.value })}
          className={INPUT}
        />
      </Field>
      <Field id={endsId} label={t('delegations.form.endsOn')} optional>
        <input
          id={endsId}
          type="date"
          min={values.startsOn || undefined}
          value={values.endsOn}
          onChange={(event) => onChange({ endsOn: event.target.value })}
          className={INPUT}
        />
      </Field>
      <Field id={reviewId} label={t('delegations.form.reviewOn')}>
        <input
          id={reviewId}
          type="date"
          required
          value={values.reviewOn}
          onChange={(event) => onChange({ reviewOn: event.target.value })}
          className={INPUT}
        />
      </Field>
    </div>
  );
}
