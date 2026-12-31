'use client';

import {
  COMMITTEE_MEMBERS_MAX,
  COMMITTEE_NAME_MAX,
  COMMITTEE_PURPOSE_MAX,
  COMMITTEES_MAX,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePeople } from '../../lib/use-people.ts';
import { documentsQuery } from '../documents/documents-query.ts';
import { Field, INPUT } from '../meetings/meeting-form-parts.tsx';
import {
  bodyOf,
  type CommitteeValues,
  changedOf,
  failedKey,
  mayBeSeated,
  missingKey,
  startingValues,
} from './committee-model.ts';
import { type Committee, type CommitteeBody, useSaveCommittee } from './use-committees.ts';

type Change = (change: Partial<CommitteeValues>) => void;

/** The submit button's words, while saving or not. */
function submitKey(editing: boolean, saving: boolean) {
  if (editing)
    return saving ? ('committees.form.saving' as const) : ('committees.form.save' as const);
  return saving ? ('committees.form.adding' as const) : ('committees.form.add' as const);
}

/**
 * Add a committee, or change one: its name and purpose, its chair and
 * members (people on the roster), its terms of reference and the day they
 * are next reviewed.
 */
export function CommitteeForm({
  workspaceId,
  committee,
  onDone,
}: {
  workspaceId: string;
  /** The committee to change; a new one when not given. */
  committee?: Committee;
  onDone: () => void;
}) {
  const { t } = useT();
  const nameId = useId();
  const purposeId = useId();
  const [values, setValues] = useState<CommitteeValues>(() => startingValues(committee));
  const [tried, setTried] = useState(false);
  const save = useSaveCommittee(workspaceId, committee?.id);
  const set: Change = (change) => setValues((now) => ({ ...now, ...change }));
  const editing = Boolean(committee);
  const missing = missingKey(values, COMMITTEE_MEMBERS_MAX);

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (save.isPending || missing) return;
    const body = bodyOf(values);
    const sent = committee ? changedOf(bodyOf(startingValues(committee)), body) : body;
    if (Object.keys(sent).length === 0) {
      onDone();
      return;
    }
    save.mutate(sent as Partial<CommitteeBody>, { onSuccess: onDone });
  }

  const code = save.error instanceof ApiError ? save.error.code : null;
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={t(editing ? 'committees.form.editLabel' : 'committees.form.addLabel')}
      className="space-y-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <Field id={nameId} label={t('committees.form.name')}>
        <input
          id={nameId}
          value={values.name}
          maxLength={COMMITTEE_NAME_MAX}
          placeholder={t('committees.form.nameHint')}
          onChange={(event) => set({ name: event.target.value })}
          className={INPUT}
        />
      </Field>
      <Field id={purposeId} label={t('committees.form.purpose')} optional>
        <textarea
          id={purposeId}
          rows={3}
          value={values.purpose}
          maxLength={COMMITTEE_PURPOSE_MAX}
          placeholder={t('committees.form.purposeHint')}
          onChange={(event) => set({ purpose: event.target.value })}
          className={INPUT}
        />
      </Field>
      <PeopleFields workspaceId={workspaceId} values={values} onChange={set} />
      <TermsFields workspaceId={workspaceId} values={values} onChange={set} />
      {tried && missing ? (
        <InlineError>{t(missing, { max: COMMITTEE_MEMBERS_MAX })}</InlineError>
      ) : null}
      {save.isError ? (
        <InlineError>{t(failedKey(code), { max: COMMITTEES_MAX })}</InlineError>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line/60 pt-3">
        <Button variant="ghost" onClick={onDone}>
          {t('committees.form.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {t(submitKey(editing, save.isPending))}
        </Button>
      </div>
    </form>
  );
}

/** Its chair, and who else sits on it: people on the roster here. */
function PeopleFields({
  workspaceId,
  values,
  onChange,
}: {
  workspaceId: string;
  values: CommitteeValues;
  onChange: Change;
}) {
  const { t } = useT();
  const chairId = useId();
  const countId = useId();
  const { list } = usePeople(workspaceId);
  const people = list.filter(mayBeSeated);
  const others = people.filter((person) => person.userId !== values.chairId);
  const chosen = values.memberIds.filter((id) => id !== values.chairId);
  const toggle = (userId: string, on: boolean) =>
    onChange({
      memberIds: on
        ? [...values.memberIds, userId]
        : values.memberIds.filter((id) => id !== userId),
    });
  return (
    <div className="space-y-3">
      <Field id={chairId} label={t('committees.form.chair')} optional>
        <select
          id={chairId}
          value={values.chairId}
          onChange={(event) => onChange({ chairId: event.target.value })}
          className={INPUT}
        >
          <option value="">{t('committees.form.noChair')}</option>
          {people.map((person) => (
            <option key={person.userId} value={person.userId}>
              {person.name}
            </option>
          ))}
        </select>
      </Field>
      <fieldset aria-describedby={countId} className="min-w-0 space-y-1.5">
        <legend className="mb-1 text-xs font-medium text-muted">
          {t('committees.form.members')}
        </legend>
        <p id={countId} className="text-xs tabular-nums text-faint">
          {t('committees.form.membersCount', {
            count: chosen.length,
            max: COMMITTEE_MEMBERS_MAX,
          })}
        </p>
        {others.length === 0 ? (
          <p className="text-sm text-muted">{t('committees.form.noPeople')}</p>
        ) : (
          <ul className="grid max-h-64 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2">
            {others.map((person) => (
              <li key={person.userId} className="min-w-0">
                <label className="flex min-h-8 items-center gap-2 text-sm text-content">
                  <input
                    type="checkbox"
                    checked={values.memberIds.includes(person.userId)}
                    onChange={(event) => toggle(person.userId, event.target.checked)}
                    className="size-4 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 truncate">{person.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
    </div>
  );
}

/** Its terms of reference, a published document here, and their review day. */
function TermsFields({
  workspaceId,
  values,
  onChange,
}: {
  workspaceId: string;
  values: CommitteeValues;
  onChange: Change;
}) {
  const { t } = useT();
  const termsId = useId();
  const hintId = useId();
  const reviewId = useId();
  const documents = useQuery(documentsQuery(workspaceId));
  const published = (documents.data?.documents ?? []).filter((doc) => !doc.draft);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="min-w-0">
        <Field id={termsId} label={t('committees.form.terms')} optional>
          <select
            id={termsId}
            value={values.termsDocumentId}
            aria-describedby={hintId}
            onChange={(event) => onChange({ termsDocumentId: event.target.value })}
            className={INPUT}
          >
            <option value="">{t('committees.form.noTerms')}</option>
            {published.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title}
              </option>
            ))}
          </select>
        </Field>
        <p id={hintId} className="mt-1 text-pretty text-xs text-faint">
          {t('committees.form.termsHint')}
        </p>
      </div>
      <Field id={reviewId} label={t('committees.form.reviewOn')} optional>
        <input
          id={reviewId}
          type="date"
          value={values.termsReviewOn}
          onChange={(event) => onChange({ termsReviewOn: event.target.value })}
          className={INPUT}
        />
      </Field>
    </div>
  );
}
