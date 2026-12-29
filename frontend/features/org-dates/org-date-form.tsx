'use client';

import {
  isOrgDateRule,
  nextOrgDate,
  ORG_DATE_LEAD_DAYS_MAX,
  ORG_DATE_NAME_MAX,
  ORG_DATE_NOTES_MAX,
  ORG_DATE_RULE_KINDS,
  ORG_DATE_WEEKDAY_NTHS,
  ORG_DATE_WORKDAY_NTHS,
  type OrgDateRule,
  type OrgDateRuleKind,
} from '@robis/shared';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { seatsToGive } from '../seats/seat-model.ts';
import { useSeats } from '../seats/use-seats.ts';
import { localDay, monthName, nthWord, orgDay, weekdayName } from './org-date-model.ts';
import { type OrgDateView, useSaveOrgDate } from './use-org-dates.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
/** Monday first, as the week reads in English and Spanish. */
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
const FEBRUARY = 2;
const LEAP_DAY = 29;

/** A date as the form holds it: every rule field, whichever kind is picked. */
type Draft = {
  name: string;
  kind: OrgDateRuleKind;
  month: number;
  day: number;
  weekday: number;
  nth: number;
  leadDays: number;
  /** Empty for everyone. */
  seatId: string;
  notes: string;
};

function draftOf(date: OrgDateView | undefined): Draft {
  const rule = date?.rule;
  return {
    name: date?.name ?? '',
    kind: rule?.kind ?? 'fixed',
    month: rule?.month ?? 1,
    day: rule?.kind === 'fixed' ? rule.day : 1,
    weekday: rule?.kind === 'weekday' ? rule.weekday : 1,
    nth: rule && rule.kind !== 'fixed' ? rule.nth : 1,
    leadDays: date?.leadDays ?? 0,
    seatId: date?.seat?.id ?? '',
    notes: date?.notes ?? '',
  };
}

/** The rule the draft names, for the kind picked. */
function ruleOf(draft: Draft): OrgDateRule {
  switch (draft.kind) {
    case 'fixed':
      return { kind: 'fixed', month: draft.month, day: draft.day };
    case 'weekday':
      return { kind: 'weekday', month: draft.month, weekday: draft.weekday, nth: draft.nth };
    case 'workday':
      return {
        kind: 'workday',
        month: draft.month,
        nth: (ORG_DATE_WORKDAY_NTHS as readonly number[]).includes(draft.nth) ? draft.nth : 1,
      };
  }
}

/** A labelled field, its label tied to the control. */
function Field({
  label,
  id,
  className = '',
  children,
}: {
  label: string;
  id: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {children}
    </div>
  );
}

/** The rule's fields: the kind, its month, and the day, weekday or which one it needs. */
function RuleFields({ draft, onChange }: { draft: Draft; onChange: (next: Draft) => void }) {
  const { t, locale } = useT();
  const id = useId();
  const nths = draft.kind === 'workday' ? ORG_DATE_WORKDAY_NTHS : ORG_DATE_WEEKDAY_NTHS;
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  return (
    <>
      <Field label={t('orgDates.form.kind')} id={`${id}-kind`}>
        <select
          id={`${id}-kind`}
          value={draft.kind}
          onChange={(event) => set({ kind: event.target.value as OrgDateRuleKind })}
          className={FIELD}
        >
          {ORG_DATE_RULE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`orgDates.kind.${kind}`)}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {draft.kind === 'fixed' ? (
          <Field label={t('orgDates.form.day')} id={`${id}-day`}>
            <select
              id={`${id}-day`}
              value={draft.day}
              onChange={(event) => set({ day: Number(event.target.value) })}
              className={FIELD}
            >
              {DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label={t('orgDates.form.which')} id={`${id}-nth`}>
            <select
              id={`${id}-nth`}
              value={draft.nth}
              onChange={(event) => set({ nth: Number(event.target.value) })}
              className={FIELD}
            >
              {nths.map((nth) => (
                <option key={nth} value={nth}>
                  {nthWord(nth, locale)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {draft.kind === 'weekday' ? (
          <Field label={t('orgDates.form.weekday')} id={`${id}-weekday`}>
            <select
              id={`${id}-weekday`}
              value={draft.weekday}
              onChange={(event) => set({ weekday: Number(event.target.value) })}
              className={FIELD}
            >
              {WEEKDAYS.map((weekday) => (
                <option key={weekday} value={weekday}>
                  {weekdayName(weekday, locale)}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label={t('orgDates.form.month')} id={`${id}-month`}>
          <select
            id={`${id}-month`}
            value={draft.month}
            onChange={(event) => set({ month: Number(event.target.value) })}
            className={FIELD}
          >
            {MONTHS.map((month) => (
              <option key={month} value={month}>
                {monthName(month, locale)}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </>
  );
}

/** The next time the draft's rule comes, or why it cannot. */
function RulePreview({ draft }: { draft: Draft }) {
  const { t, locale } = useT();
  const rule = ruleOf(draft);
  if (!isOrgDateRule(rule)) return <InlineError>{t('orgDates.form.badDay')}</InlineError>;
  const leap = rule.kind === 'fixed' && rule.month === FEBRUARY && rule.day === LEAP_DAY;
  return (
    <p className="text-xs text-muted" aria-live="polite">
      {t('orgDates.form.preview', {
        date: orgDay(nextOrgDate(rule, localDay(new Date())), locale),
      })}
      {leap ? ` ${t('orgDates.form.leapNote')}` : null}
    </p>
  );
}

/** Who the date is for: a seat in use, or everyone. */
function SeatField({
  workspaceId,
  draft,
  onChange,
}: {
  workspaceId: string;
  draft: Draft;
  onChange: (next: Draft) => void;
}) {
  const { t, locale } = useT();
  const id = useId();
  const seats = useSeats(workspaceId);
  const choices = seatsToGive(seats.data?.seats ?? [], locale);
  return (
    <Field label={t('orgDates.form.seat')} id={id}>
      <select
        id={id}
        value={draft.seatId}
        onChange={(event) => onChange({ ...draft, seatId: event.target.value })}
        className={FIELD}
      >
        <option value="">{t('orgDates.form.everyone')}</option>
        {choices.map((seat) => (
          <option key={seat.id} value={seat.id}>
            {seat.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Add a yearly date, or change one: its name, rule, seat, heads up and notes. */
export function OrgDateForm({
  workspaceId,
  date,
  onDone,
}: {
  workspaceId: string;
  /** The date to change; a new one when not given. */
  date?: OrgDateView;
  onDone: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => draftOf(date));
  const save = useSaveOrgDate(workspaceId, date?.id);
  const rule = ruleOf(draft);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending || !isOrgDateRule(rule)) return;
    save.mutate(
      {
        name: draft.name,
        rule,
        leadDays: draft.leadDays,
        seatId: draft.seatId || null,
        notes: draft.notes.trim() || null,
      },
      { onSuccess: onDone },
    );
  };
  const editing = Boolean(date);
  return (
    <form
      onSubmit={submit}
      aria-label={editing ? t('orgDates.editNamed', { name: date?.name ?? '' }) : t('orgDates.new')}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <Field label={t('orgDates.form.name')} id={`${id}-name`}>
        <input
          id={`${id}-name`}
          required
          maxLength={ORG_DATE_NAME_MAX}
          value={draft.name}
          placeholder={t('orgDates.form.namePlaceholder')}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          className={FIELD}
        />
      </Field>
      <RuleFields draft={draft} onChange={setDraft} />
      <RulePreview draft={draft} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SeatField workspaceId={workspaceId} draft={draft} onChange={setDraft} />
        <Field label={t('orgDates.form.leadDays')} id={`${id}-lead`}>
          <input
            id={`${id}-lead`}
            type="number"
            required
            min={0}
            max={ORG_DATE_LEAD_DAYS_MAX}
            value={draft.leadDays}
            aria-describedby={`${id}-lead-note`}
            onChange={(event) => setDraft({ ...draft, leadDays: Number(event.target.value) })}
            className={FIELD}
          />
          <p id={`${id}-lead-note`} className="mt-1 text-xs text-faint">
            {t('orgDates.form.leadNote')}
          </p>
        </Field>
      </div>
      <Field label={t('orgDates.form.notes')} id={`${id}-notes`}>
        <textarea
          id={`${id}-notes`}
          rows={2}
          maxLength={ORG_DATE_NOTES_MAX}
          value={draft.notes}
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          className={FIELD}
        />
      </Field>
      {save.isError ? <InlineError>{t('orgDates.form.failed')}</InlineError> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending || !isOrgDateRule(rule)}>
          {editing
            ? t(save.isPending ? 'orgDates.form.saving' : 'orgDates.form.save')
            : t(save.isPending ? 'orgDates.form.adding' : 'orgDates.form.add')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('orgDates.form.cancel')}
        </Button>
      </div>
    </form>
  );
}
