'use client';

import { PlusIcon, XIcon } from '@phosphor-icons/react';
import {
  TIME_POLL_NOTE_MAX,
  TIME_POLL_OPTIONS_MAX,
  TIME_POLL_OPTIONS_MIN,
  TIME_POLL_TITLE_MAX,
} from '@robis/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import type { Member } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { useLeaving } from '../../../lib/use-leaving.ts';
import { AttendeePicker, DURATIONS, Field, INPUT, toggled } from '../meeting-form-parts.tsx';
import {
  type CandidateProblem,
  type CandidateRow,
  candidateProblem,
  candidateTimes,
  firstCandidates,
  nextCandidate,
} from './time-poll-model.ts';
import type { NewTimePoll } from './use-time-polls.ts';

const PROBLEM: Record<CandidateProblem, MessageKey> = {
  incomplete: 'timePoll.problem.incomplete',
  tooFew: 'timePoll.problem.tooFew',
  tooMany: 'timePoll.problem.tooMany',
  past: 'timePoll.problem.past',
  twice: 'timePoll.problem.twice',
};

const ICON_BUTTON =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-md text-faint transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-40';

/** One candidate time: its day and start, in the maker's zone, and a way to take it off. */
function CandidateInputs({
  row,
  number,
  canRemove,
  onChange,
  onRemove,
}: {
  row: CandidateRow;
  number: number;
  canRemove: boolean;
  onChange: (row: CandidateRow) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <li className="flex items-center gap-2">
      <label htmlFor={`${id}-day`} className="sr-only">
        {t('timePoll.dayFor', { n: number })}
      </label>
      <input
        id={`${id}-day`}
        type="date"
        value={row.date}
        onChange={(event) => onChange({ ...row, date: event.target.value })}
        required
        className={`${INPUT} min-w-0 flex-1`}
      />
      <label htmlFor={`${id}-start`} className="sr-only">
        {t('timePoll.startFor', { n: number })}
      </label>
      <input
        id={`${id}-start`}
        type="time"
        value={row.time}
        onChange={(event) => onChange({ ...row, time: event.target.value })}
        required
        className={`${INPUT} w-[6.5rem] shrink-0`}
      />
      <button
        type="button"
        onClick={onRemove}
        disabled={!canRemove}
        aria-label={t('timePoll.removeTime', { n: number })}
        className={ICON_BUTTON}
      >
        <XIcon aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

/**
 * Find a time: a title, a length, a note, the people to ask and two to
 * twelve candidate times. A native modal `<dialog>`, as scheduling one is.
 */
export function TimePollDialog({
  open,
  members,
  currentUserId,
  saving,
  error,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  members: Member[];
  currentUserId: string | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (poll: NewTimePoll) => void;
}) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const leave = useLeaving(dialog, onCancel);
  const fieldId = useId();

  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [rows, setRows] = useState<CandidateRow[]>(() => firstCandidates(new Date()));
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const [tried, setTried] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      delete element.dataset.leaving;
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);

  // Start fresh each time it opens, so a cancelled draft does not come back.
  useEffect(() => {
    if (!open) return;
    setTitle('');
    setNote('');
    setDurationMinutes(60);
    setRows(firstCandidates(new Date()));
    setAsked(new Set());
    setTried(false);
  }, [open]);

  const problem = candidateProblem(rows, new Date());

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    const trimmed = title.trim();
    if (saving || !trimmed || problem) return;
    onSubmit({
      title: trimmed,
      note: note.trim() || null,
      durationMinutes,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      options: candidateTimes(rows),
      peopleIds: [...asked],
    });
  }

  const change = (next: CandidateRow) =>
    setRows((current) => current.map((row) => (row.key === next.key ? next : row)));

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${fieldId}-heading`}
      aria-describedby={`${fieldId}-lead`}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      className="w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-raised p-0 text-content shadow-dialog backdrop:bg-black/60"
    >
      <form onSubmit={submit} noValidate className="space-y-4 p-5 sm:p-6">
        <header>
          <h2 id={`${fieldId}-heading`} className="text-base font-semibold text-content">
            {t('timePoll.find')}
          </h2>
          <p id={`${fieldId}-lead`} className="mt-0.5 text-xs text-faint">
            {t('timePoll.dialogLead')}
          </p>
        </header>

        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field id={`${fieldId}-title`} label={t('timePoll.titleLabel')}>
            <input
              id={`${fieldId}-title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={TIME_POLL_TITLE_MAX}
              required
              placeholder={t('timePoll.titlePlaceholder')}
              className={INPUT}
            />
          </Field>
          <Field id={`${fieldId}-length`} label={t('timePoll.length')}>
            <select
              id={`${fieldId}-length`}
              value={durationMinutes}
              onChange={(event) => setDurationMinutes(Number(event.target.value))}
              className={INPUT}
            >
              {DURATIONS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {t('meeting.minutes', { count: minutes })}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-muted">{t('timePoll.times')}</legend>
          <ol className="space-y-2">
            {rows.map((row, index) => (
              <CandidateInputs
                key={row.key}
                row={row}
                number={index + 1}
                canRemove={rows.length > TIME_POLL_OPTIONS_MIN}
                onChange={change}
                onRemove={() => setRows((current) => current.filter((r) => r.key !== row.key))}
              />
            ))}
          </ol>
          <Button
            size="sm"
            variant="ghost"
            className="min-h-6"
            disabled={rows.length >= TIME_POLL_OPTIONS_MAX}
            onClick={() => setRows((current) => [...current, nextCandidate(current, new Date())])}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            {t('timePoll.addTime')}
          </Button>
          {tried && problem ? (
            <InlineError>
              {t(PROBLEM[problem], { min: TIME_POLL_OPTIONS_MIN, max: TIME_POLL_OPTIONS_MAX })}
            </InlineError>
          ) : null}
        </fieldset>

        <Field id={`${fieldId}-note`} label={t('timePoll.note')} optional>
          <textarea
            id={`${fieldId}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            maxLength={TIME_POLL_NOTE_MAX}
            placeholder={t('timePoll.notePlaceholder')}
            className={`${INPUT} resize-none`}
          />
        </Field>

        <AttendeePicker
          legend={t('timePoll.ask')}
          // People say when they are free; an agent cannot answer.
          members={members.filter((member) => member.kind !== 'agent')}
          currentUserId={currentUserId}
          chosen={asked}
          onToggle={(userId) => setAsked((current) => toggled(current, userId))}
        />

        {error ? <InlineError>{error}</InlineError> : null}

        <footer className="flex justify-end gap-2 border-t border-line/60 pt-4">
          <Button variant="ghost" onClick={leave}>
            {t('timePoll.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={saving || !title.trim()}>
            {saving ? t('timePoll.sending') : t('timePoll.send')}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
