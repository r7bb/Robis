'use client';

import {
  SIGNUP_COMING_MAX,
  SIGNUP_LABEL_MAX,
  SIGNUP_NOTE_MAX,
  SIGNUP_PLACE_MAX,
  SIGNUP_SHIFTS_MAX,
  SIGNUP_TITLE_MAX,
} from '@robis/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { errorId, FIELD, Field } from '../reimbursements/field.tsx';
import { failureKey } from './failure.ts';
import {
  copyDraft,
  draftOf,
  emptyShift,
  isReady,
  type SheetDraft,
  type SheetProblems,
  type ShiftDraft,
  sheetBody,
  sheetProblems,
} from './signup-model.ts';
import { type Sheet, useSaveSheet } from './use-signup-sheets.ts';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

/**
 * A new sheet, or the edit of one: its title, day, place and note, then
 * its shifts, one row each (a label, a start and end time if wanted, its
 * places and the hours it credits), with Add a shift and Remove. Focus
 * starts on the title; a shift added takes focus at its label, and a
 * shift removed hands it to Add a shift.
 */
export function SheetForm({
  workspaceId,
  sheet,
  copyOf = null,
  onDone,
}: {
  workspaceId: string;
  sheet: Sheet | null;
  /** For a new sheet: the sheet it starts as a copy of, a week on. */
  copyOf?: Sheet | null;
  onDone: () => void;
}) {
  const { t, locale } = useT();
  const id = useId();
  const today = localToday();
  const nextKey = useRef(0);
  const newKey = () => `new-${++nextKey.current}`;
  const [draft, setDraft] = useState<SheetDraft>(() =>
    sheet
      ? draftOf(sheet, locale)
      : copyOf
        ? copyDraft(copyOf, today, locale)
        : { title: '', heldOn: today, place: '', note: '', shifts: [emptyShift('new-0')] },
  );
  const [shown, setShown] = useState<SheetProblems>({ shifts: {} });
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const title = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const save = useSaveSheet(workspaceId);

  useEffect(() => title.current?.focus(), []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    const problems = sheetProblems(draft, today, sheet !== null && draft.heldOn === sheet.heldOn);
    setShown(problems);
    if (!isReady(problems)) return;
    save.mutate({ sheetId: sheet?.id ?? null, body: sheetBody(draft) }, { onSuccess: onDone });
  };
  const set = (patch: Partial<SheetDraft>) => setDraft({ ...draft, ...patch });
  const setShift = (key: string, patch: Partial<ShiftDraft>) =>
    set({
      shifts: draft.shifts.map((shift) => (shift.key === key ? { ...shift, ...patch } : shift)),
    });
  const addShift = () => {
    const key = newKey();
    set({ shifts: [...draft.shifts, emptyShift(key)] });
    setFocusKey(key);
  };
  const removeShift = (key: string) => {
    set({ shifts: draft.shifts.filter((shift) => shift.key !== key) });
    add.current?.focus();
  };
  const problem = (field: 'title' | 'heldOn' | 'place' | 'note') =>
    shown[field] ? t(shown[field]) : null;
  const invalid = (field: 'title' | 'heldOn' | 'place' | 'note') => ({
    'aria-invalid': Boolean(shown[field]),
    'aria-describedby': shown[field] ? errorId(`${id}-${field}`) : undefined,
  });

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={
        sheet
          ? t('signups.form.editLabel', { title: sheet.title })
          : copyOf
            ? t('signups.form.copyLabel', { title: copyOf.title })
            : t('signups.form.newLabel')
      }
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
        <Field label={t('signups.form.title')} id={`${id}-title`} error={problem('title')}>
          <input
            ref={title}
            id={`${id}-title`}
            maxLength={SIGNUP_TITLE_MAX}
            value={draft.title}
            placeholder={t('signups.form.titlePlaceholder')}
            onChange={(event) => set({ title: event.target.value })}
            className={FIELD}
            {...invalid('title')}
          />
        </Field>
        <Field label={t('signups.form.day')} id={`${id}-heldOn`} error={problem('heldOn')}>
          <input
            id={`${id}-heldOn`}
            type="date"
            min={today}
            value={draft.heldOn}
            onChange={(event) => set({ heldOn: event.target.value })}
            className={FIELD}
            {...invalid('heldOn')}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('signups.form.place')} id={`${id}-place`} error={problem('place')}>
          <input
            id={`${id}-place`}
            maxLength={SIGNUP_PLACE_MAX}
            value={draft.place}
            onChange={(event) => set({ place: event.target.value })}
            className={FIELD}
            {...invalid('place')}
          />
        </Field>
        <Field label={t('signups.form.note')} id={`${id}-note`} error={problem('note')}>
          <textarea
            id={`${id}-note`}
            rows={1}
            maxLength={SIGNUP_NOTE_MAX}
            value={draft.note}
            onChange={(event) => set({ note: event.target.value })}
            className={`${FIELD} resize-y`}
            {...invalid('note')}
          />
        </Field>
      </div>
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-1 text-sm font-semibold text-content">
          {t('signups.form.shifts')}
        </legend>
        <ol className="space-y-3">
          {draft.shifts.map((shift, index) => (
            <ShiftFields
              key={shift.key}
              shift={shift}
              n={index + 1}
              problems={shown.shifts[shift.key] ?? {}}
              focus={focusKey === shift.key}
              removable={draft.shifts.length > 1}
              onChange={(patch) => setShift(shift.key, patch)}
              onRemove={() => removeShift(shift.key)}
            />
          ))}
        </ol>
        {draft.shifts.length < SIGNUP_SHIFTS_MAX ? (
          <Button ref={add} size="sm" variant="ghost" className={ACTION} onClick={addShift}>
            {t('signups.form.addShift')}
          </Button>
        ) : null}
      </fieldset>
      <p className="max-w-[60ch] text-xs text-muted">{t('signups.form.hint')}</p>
      {save.isError ? (
        <InlineError>{t(failureKey(save.error), { max: SIGNUP_COMING_MAX })}</InlineError>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {t(
            save.isPending
              ? 'signups.form.saving'
              : sheet
                ? 'signups.form.submitEdit'
                : 'signups.form.submitNew',
          )}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('signups.form.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** One shift's row: label across a phone, then times, places and hours two by two. */
function ShiftFields({
  shift,
  n,
  problems,
  focus,
  removable,
  onChange,
  onRemove,
}: {
  shift: ShiftDraft;
  n: number;
  problems: SheetProblems['shifts'][string];
  focus: boolean;
  removable: boolean;
  onChange: (patch: Partial<ShiftDraft>) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const label = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) label.current?.focus();
  }, [focus]);
  const said = (field: keyof typeof problems) => (problems[field] ? t(problems[field]) : null);
  const invalid = (field: keyof typeof problems) => ({
    'aria-invalid': Boolean(problems[field]),
    'aria-describedby': problems[field] ? errorId(`${id}-${field}`) : undefined,
  });
  return (
    <li className="rounded-lg border border-line/60 bg-surface/60 p-3">
      <fieldset className="min-w-0">
        <legend className="sr-only">{t('signups.form.shiftN', { n })}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_5rem_6rem_auto] sm:items-start">
          <Field
            label={t('signups.form.label')}
            id={`${id}-label`}
            error={said('label')}
            className="col-span-2 sm:col-span-1"
          >
            <input
              ref={label}
              id={`${id}-label`}
              maxLength={SIGNUP_LABEL_MAX}
              value={shift.label}
              placeholder={t('signups.form.labelPlaceholder')}
              onChange={(event) => onChange({ label: event.target.value })}
              className={FIELD}
              {...invalid('label')}
            />
          </Field>
          <Field label={t('signups.form.starts')} id={`${id}-startsAt`}>
            <input
              id={`${id}-startsAt`}
              type="time"
              value={shift.startsAt}
              onChange={(event) => onChange({ startsAt: event.target.value })}
              className={`${FIELD} tabular-nums`}
            />
          </Field>
          <Field label={t('signups.form.ends')} id={`${id}-endsAt`} error={said('endsAt')}>
            <input
              id={`${id}-endsAt`}
              type="time"
              value={shift.endsAt}
              onChange={(event) => onChange({ endsAt: event.target.value })}
              className={`${FIELD} tabular-nums`}
              {...invalid('endsAt')}
            />
          </Field>
          <Field label={t('signups.form.spots')} id={`${id}-spots`} error={said('spots')}>
            <input
              id={`${id}-spots`}
              inputMode="numeric"
              autoComplete="off"
              value={shift.spots}
              onChange={(event) => onChange({ spots: event.target.value })}
              className={`${FIELD} tabular-nums`}
              {...invalid('spots')}
            />
          </Field>
          <Field label={t('signups.form.hours')} id={`${id}-hours`} error={said('hours')}>
            <input
              id={`${id}-hours`}
              inputMode="decimal"
              autoComplete="off"
              value={shift.hours}
              onChange={(event) => onChange({ hours: event.target.value })}
              className={`${FIELD} tabular-nums`}
              {...invalid('hours')}
            />
          </Field>
          {removable ? (
            <div className="flex items-end sm:h-full sm:pb-1">
              <Button
                size="sm"
                variant="ghost"
                className={ACTION}
                aria-label={t('signups.form.removeShiftFor', { n })}
                onClick={onRemove}
              >
                {t('signups.form.removeShift')}
              </Button>
            </div>
          ) : null}
        </div>
      </fieldset>
    </li>
  );
}
