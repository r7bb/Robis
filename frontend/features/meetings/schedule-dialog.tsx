'use client';

import {
  MEETING_AGENDA_MAX_LENGTH,
  MEETING_MAX_MINUTES,
  MEETING_MIN_MINUTES,
} from '@robis/shared/limits';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { toLocalInputValue } from '../../lib/time.ts';
import { useLeaving } from '../../lib/use-leaving.ts';
import type { NewMeeting } from './types.ts';

/**
 * Schedule a meeting.
 *
 * Built on the native `<dialog>` element rather than a div with a high
 * z-index. `showModal()` brings a focus trap, Escape to dismiss, an inert
 * background and a `::backdrop` pseudo-element for free -- all of which are
 * easy to implement badly by hand, and three of which are accessibility
 * failures when you do.
 */

/** Weekly repeats on offer (B8): a month, a quarter, half a year, a year. */
const REPEATS = [4, 8, 13, 26, 52] as const;

const DURATIONS = [15, 30, 45, 60, 90, 120] as const;

/** The lengths on offer, with one drawn on the calendar among them in order. */
function durationsWith(drawn: number | null): number[] {
  const all = new Set<number>(DURATIONS);
  if (drawn !== null) all.add(drawn);
  return [...all]
    .filter((minutes) => minutes >= MEETING_MIN_MINUTES && minutes <= MEETING_MAX_MINUTES)
    .sort((a, b) => a - b);
}

const INPUT =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content placeholder:text-faint outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** Round up to the next half hour: nobody schedules a meeting for 2:07. */
function nextSlot(): Date {
  const date = new Date();
  date.setSeconds(0, 0);
  date.setMinutes(date.getMinutes() + (30 - (date.getMinutes() % 30)));

  return date;
}

/**
 * A room name with enough entropy that it cannot be guessed.
 *
 * The link is the only thing protecting the room, so a readable slug like
 * `robis-standup` would be a room anyone could walk into. 128 bits of
 * randomness via `crypto` -- `Math.random` is not suitable for something
 * acting as a credential.
 */
function generateRoomUrl(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const slug = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

  return `https://meet.jit.si/robis-${slug}`;
}

function Field({
  id,
  label,
  optional,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useT();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
        {label}
        {optional ? (
          <span className="ml-1 font-normal text-faint">{t('meeting.optional')}</span>
        ) : null}
      </label>
      {children}
    </div>
  );
}

export function ScheduleDialog({
  open,
  members,
  currentUserId,
  saving,
  error,
  onCancel,
  onSubmit,
  initialStart = null,
  initialMinutes = null,
}: {
  open: boolean;
  /** Where it starts when it opens, as drawn on the calendar; else the next half hour. */
  initialStart?: Date | null;
  /** How long, as drawn on the calendar; else half an hour. */
  initialMinutes?: number | null;
  members: Member[];
  currentUserId: string | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (meeting: NewMeeting) => void;
}) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  // Escape and Cancel play the way out before the parent closes it.
  const leave = useLeaving(dialog, onCancel);
  const fieldId = useId();

  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [startsAt, setStartsAt] = useState(() => toLocalInputValue(nextSlot()));
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [repeatCount, setRepeatCount] = useState<number | null>(null);
  const [joinUrl, setJoinUrl] = useState('');
  const [invited, setInvited] = useState<Set<string>>(new Set());

  /*
   * `open` is a prop, but `<dialog>` keeps its own open state, so the two are
   * reconciled here rather than by rendering `<dialog open>`. The attribute
   * form shows the dialog *non-modally* -- no focus trap, no backdrop, no
   * Escape -- which looks right and behaves wrongly.
   */
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;

    if (open && !element.open) {
      // Kept mounted, it still carries the last way out's mark.
      delete element.dataset.leaving;
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);

  // Start fresh each time it opens, so a cancelled draft does not reappear.
  useEffect(() => {
    if (!open) return;

    setTitle('');
    setAgenda('');
    setStartsAt(toLocalInputValue(initialStart ?? nextSlot()));
    setDurationMinutes(initialMinutes ?? 30);
    setJoinUrl('');
    setInvited(new Set());
  }, [open, initialStart, initialMinutes]);

  function toggle(userId: string) {
    setInvited((current) => {
      // A new Set rather than mutating: React compares by identity, and
      // `current.add(...)` returns the same object, so nothing would repaint.
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);

      return next;
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const trimmed = title.trim();
    if (!trimmed) return;

    onSubmit({
      title: trimmed,
      agenda: agenda.trim() || null,
      // `datetime-local` has no zone, so this parses in the organiser's own
      // timezone -- which is what they meant -- and `toISOString` converts to
      // the UTC instant the server stores.
      startsAt: new Date(startsAt).toISOString(),
      durationMinutes,
      joinUrl: joinUrl.trim() || null,
      attendeeIds: [...invited],
      // The organiser's zone: a weekly repeat keeps this time of day here
      // across clock changes (B8).
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      repeatCount,
    });
  }

  const invitable = members.filter((member) => member.userId !== currentUserId);

  return (
    <dialog
      ref={dialog}
      // Named by its heading, so it is announced as what it is (C9).
      aria-labelledby={`${fieldId}-heading`}
      aria-describedby={`${fieldId}-lead`}
      // Escape fires `cancel`, which would otherwise close the element
      // without telling the parent, leaving `open` stuck true.
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      className="w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-raised p-0 text-content shadow-dialog backdrop:bg-black/60"
    >
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <header>
          <h2 id={`${fieldId}-heading`} className="text-base font-semibold text-content">
            {t('meeting.schedule')}
          </h2>
          <p id={`${fieldId}-lead`} className="mt-0.5 text-xs text-faint">
            {t('meeting.dialogLead')}
          </p>
        </header>

        <Field id={`${fieldId}-title`} label={t('meeting.title')}>
          <input
            id={`${fieldId}-title`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            required
            placeholder={t('meeting.titlePlaceholder')}
            className={INPUT}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field id={`${fieldId}-start`} label={t('meeting.starts')}>
            <input
              id={`${fieldId}-start`}
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              required
              className={INPUT}
            />
          </Field>

          <Field id={`${fieldId}-duration`} label={t('meeting.duration')}>
            <select
              id={`${fieldId}-duration`}
              value={durationMinutes}
              onChange={(event) => setDurationMinutes(Number(event.target.value))}
              className={INPUT}
            >
              {/* In minutes, as the usual lengths are, so a drawn 75 sits plainly between 60 and 90. */}
              {durationsWith(initialMinutes).map((minutes) => (
                <option key={minutes} value={minutes}>
                  {t('meeting.minutes', { count: minutes })}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field id={`${fieldId}-repeat`} label={t('meeting.repeats')}>
          <select
            id={`${fieldId}-repeat`}
            value={repeatCount ?? ''}
            onChange={(event) =>
              setRepeatCount(event.target.value === '' ? null : Number(event.target.value))
            }
            className={INPUT}
          >
            <option value="">{t('meeting.noRepeat')}</option>
            {REPEATS.map((weeks) => (
              <option key={weeks} value={weeks}>
                {t('meeting.weeklyTimes', { count: weeks })}
              </option>
            ))}
          </select>
        </Field>

        <Field id={`${fieldId}-agenda`} label={t('meeting.agenda')} optional>
          <textarea
            id={`${fieldId}-agenda`}
            value={agenda}
            onChange={(event) => setAgenda(event.target.value)}
            rows={3}
            maxLength={MEETING_AGENDA_MAX_LENGTH}
            placeholder={t('meeting.agendaPlaceholder')}
            className={`${INPUT} resize-none`}
          />
        </Field>

        <Field id={`${fieldId}-link`} label={t('meeting.joinLink')} optional>
          <div className="flex gap-2">
            <input
              id={`${fieldId}-link`}
              type="url"
              value={joinUrl}
              onChange={(event) => setJoinUrl(event.target.value)}
              placeholder="https://…"
              className={INPUT}
            />

            <Button size="sm" onClick={() => setJoinUrl(generateRoomUrl())}>
              {t('meeting.generate')}
            </Button>
          </div>

          {/*
           * Said plainly, because it is the one thing on this form that
           * involves anyone outside Robis. "Generate" mints a URL for the
           * public Jitsi instance; Robis does not run it, does not book it,
           * and cannot promise it will be there.
           */}
          <p className="mt-1 text-[0.625rem] text-faint">{t('meeting.generateNote')}</p>
        </Field>

        {invitable.length > 0 ? (
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium text-muted">{t('meeting.invite')}</legend>

            <ul className="max-h-36 space-y-px overflow-y-auto rounded-lg border border-line/70 bg-surface p-1">
              {invitable.map((member) => (
                <li key={member.userId}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors hover:bg-content/5">
                    <input
                      type="checkbox"
                      checked={invited.has(member.userId)}
                      onChange={() => toggle(member.userId)}
                      className="accent-accent"
                    />
                    <Avatar name={member.name} seed={member.userId} size="sm" />
                    <span className="truncate text-muted">{member.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}

        {error ? <InlineError>{error}</InlineError> : null}

        <footer className="flex justify-end gap-2 border-t border-line/60 pt-4">
          <Button variant="ghost" onClick={leave}>
            {t('meeting.cancel')}
          </Button>

          <Button type="submit" variant="primary" disabled={saving || !title.trim()}>
            {saving ? t('meeting.scheduling') : t('meeting.scheduleButton')}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
