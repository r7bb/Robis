'use client';

import {
  hoursOfQuarters,
  SERVICE_NOTE_MAX,
  SERVICE_PENDING_MAX,
  SERVICE_WHAT_MAX,
} from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { errorId, FIELD, Field } from '../reimbursements/field.tsx';
import {
  type EntryDraft,
  type EntryProblems,
  entryProblems,
  parseHours,
} from './service-hours-model.ts';
import { useLogHours } from './use-service-hours.ts';

/**
 * Log your own service hours: the day (today or before), how long in
 * quarter hours, what you did, and a note if wanted. A member is told an
 * owner or admin approves them before they count; an owner or admin is
 * told theirs count at once.
 */
export function LogForm({
  workspaceId,
  keeper,
  onDone,
}: {
  workspaceId: string;
  keeper: boolean;
  onDone: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const today = localToday();
  const [draft, setDraft] = useState<EntryDraft>({ servedOn: today, hours: '', what: '' });
  const [note, setNote] = useState('');
  const [shown, setShown] = useState<EntryProblems>({});
  const logging = useLogHours(workspaceId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (logging.isPending) return;
    const problems = entryProblems(draft, today);
    setShown(problems);
    const quarters = parseHours(draft.hours);
    if (Object.keys(problems).length > 0 || quarters === null) return;
    logging.mutate(
      {
        servedOn: draft.servedOn,
        hours: hoursOfQuarters(quarters),
        what: draft.what.trim(),
        note: note.trim() || null,
      },
      { onSuccess: onDone },
    );
  };
  const set = (patch: Partial<EntryDraft>) => setDraft({ ...draft, ...patch });
  const problem = (field: keyof EntryDraft) => (shown[field] ? t(shown[field]) : null);
  const invalid = (field: keyof EntryDraft) => ({
    'aria-invalid': Boolean(shown[field]),
    'aria-describedby': shown[field] ? errorId(`${id}-${field}`) : undefined,
  });

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={t('serviceHours.form.label')}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <div className="grid gap-3 sm:grid-cols-[11rem_8rem_1fr]">
        <Field label={t('serviceHours.form.day')} id={`${id}-servedOn`} error={problem('servedOn')}>
          <input
            id={`${id}-servedOn`}
            type="date"
            max={today}
            value={draft.servedOn}
            onChange={(event) => set({ servedOn: event.target.value })}
            className={FIELD}
            {...invalid('servedOn')}
          />
        </Field>
        <Field label={t('serviceHours.form.hours')} id={`${id}-hours`} error={problem('hours')}>
          <input
            id={`${id}-hours`}
            inputMode="decimal"
            autoComplete="off"
            value={draft.hours}
            placeholder="1.5"
            onChange={(event) => set({ hours: event.target.value })}
            className={`${FIELD} tabular-nums`}
            {...invalid('hours')}
          />
        </Field>
        <Field label={t('serviceHours.form.what')} id={`${id}-what`} error={problem('what')}>
          <input
            id={`${id}-what`}
            maxLength={SERVICE_WHAT_MAX}
            value={draft.what}
            placeholder={t('serviceHours.form.whatPlaceholder')}
            onChange={(event) => set({ what: event.target.value })}
            className={FIELD}
            {...invalid('what')}
          />
        </Field>
      </div>
      <Field label={t('serviceHours.form.note')} id={`${id}-note`}>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={SERVICE_NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className={`${FIELD} resize-y`}
        />
      </Field>
      <p className="max-w-[60ch] text-xs text-muted">
        {t(keeper ? 'serviceHours.form.keeperHint' : 'serviceHours.form.memberHint')}
      </p>
      {logging.isError ? (
        <InlineError>
          {logging.error instanceof ApiError && logging.error.code === 'too_many_waiting'
            ? t('serviceHours.form.tooManyWaiting', { max: SERVICE_PENDING_MAX })
            : t('serviceHours.form.failed')}
        </InlineError>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={logging.isPending}>
          {t(logging.isPending ? 'serviceHours.form.logging' : 'serviceHours.form.submit')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('serviceHours.form.cancel')}
        </Button>
      </div>
    </form>
  );
}
