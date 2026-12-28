'use client';

import { BellRingingIcon, XIcon } from '@phosphor-icons/react';
import {
  ANSWER_REMINDER_CHOICES,
  type AnswerReminderChoice,
  type AnswerReminderPlace,
} from '@robis/shared';
import { type RefObject, useCallback, useEffect, useId, useRef, useState } from 'react';
import { formatWhen } from '../../components/snooze-choices.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  useAnswerReminder,
  useCancelAnswerReminder,
  useSetAnswerReminder,
} from './use-answer-reminders.ts';

/**
 * Remind me if no one answers, on your own chat messages: the choice in a
 * message's tools (and so in its menu), the small "Reminder set" mark with
 * its Cancel under the message, and the same choice beside the message
 * box, kept for the next message sent. Only the author ever sees any of it.
 */

const TOOL =
  'rounded px-1.5 py-0.5 text-[0.625rem] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';
const CHOICE =
  'block w-full rounded-md px-2.5 py-1.5 text-left text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:bg-surface focus-visible:outline-none disabled:opacity-50';

/** Closes an open panel on Escape or a press anywhere outside `wrap`. */
function useCloseAway(open: boolean, close: () => void, wrap: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onPress = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open, close, wrap]);
}

/** The three moments, as a group of buttons. A fieldset, so a message's menu never lists them. */
function Choices({
  onChoose,
  pending = false,
  chosen = null,
}: {
  onChoose: (after: AnswerReminderChoice) => void;
  pending?: boolean;
  chosen?: AnswerReminderChoice | null;
}) {
  const { t } = useT();
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="px-2.5 pb-1 pt-0.5 text-xs font-medium text-muted">
        {t('chat.noAnswer.title')}
      </legend>
      {ANSWER_REMINDER_CHOICES.map((choice) => (
        <button
          key={choice}
          type="button"
          disabled={pending}
          aria-pressed={chosen === null ? undefined : chosen === choice}
          onClick={() => onChoose(choice)}
          className={CHOICE}
        >
          {t(`chat.noAnswer.${choice}`)}
        </button>
      ))}
    </fieldset>
  );
}

/**
 * In a message's tools, on your own message with no reminder yet: opens
 * the three choices beside it. Gone once one is set; the mark then offers
 * Cancel.
 */
export function NoAnswerButton({
  workspaceId,
  place,
  messageId,
}: {
  workspaceId: string;
  place: AnswerReminderPlace;
  messageId: string;
}) {
  const reminder = useAnswerReminder(workspaceId, messageId);
  const set = useSetAnswerReminder(workspaceId);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);
  const { t } = useT();
  useCloseAway(open, close, wrap);
  if (reminder) return null;
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-menu-label={t('chat.noAnswer.title')}
        title={t('chat.noAnswer.title')}
        onClick={() => setOpen((was) => !was)}
        className={TOOL}
      >
        {t('chat.noAnswer.button')}
      </button>
      {open ? (
        <div
          id={panelId}
          className="absolute right-0 z-20 mt-1 w-60 whitespace-normal rounded-lg border border-line bg-raised p-1.5 shadow-xl"
        >
          <Choices
            pending={set.isPending}
            onChoose={(after) => set.mutate({ place, messageId, after }, { onSuccess: close })}
          />
          {set.isError ? (
            <p role="alert" className="px-2.5 pt-1 text-xs text-danger-soft">
              {(set.error as Error).message}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Under your own message with a reminder waiting: that it is set, for when, and Cancel. */
export function NoAnswerMark({
  workspaceId,
  messageId,
}: {
  workspaceId: string;
  messageId: string;
}) {
  const reminder = useAnswerReminder(workspaceId, messageId);
  const cancel = useCancelAnswerReminder(workspaceId);
  const { t } = useT();
  if (!reminder) return null;
  return (
    <p className="mt-0.5 flex items-center gap-1.5 text-[0.6875rem] text-accent-soft">
      <BellRingingIcon size={12} aria-hidden="true" />
      <span title={t('chat.noAnswer.when', { when: formatWhen(reminder.dueAt) })}>
        {t('chat.noAnswer.set')}
      </span>
      <time dateTime={new Date(reminder.dueAt).toISOString()} className="text-faint">
        {formatWhen(reminder.dueAt)}
      </time>
      <button
        type="button"
        onClick={() => cancel.mutate(reminder.id)}
        disabled={cancel.isPending}
        aria-label={t('chat.noAnswer.cancelLabel')}
        className="rounded px-1 text-faint underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
      >
        {t('chat.cancel')}
      </button>
      {cancel.isError ? (
        <span role="alert" className="text-danger-soft">
          {t('chat.noAnswer.notCancelled')}
        </span>
      ) : null}
    </p>
  );
}

/**
 * Beside the message box: choose before sending, and the next message sent
 * gets the reminder. Shows what was chosen, with a way to take it back.
 */
export function NoAnswerChoice({
  value,
  onChange,
  disabled = false,
}: {
  value: AnswerReminderChoice | null;
  onChange: (choice: AnswerReminderChoice | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);
  const { t } = useT();
  useCloseAway(open, close, wrap);
  return (
    <div ref={wrap} className="relative flex items-center gap-1">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={t('chat.noAnswer.title')}
        onClick={() => setOpen((was) => !was)}
        className={`inline-flex size-7 items-center justify-center rounded-md transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 ${
          value ? 'text-accent-soft' : 'text-faint'
        }`}
      >
        <BellRingingIcon size={16} aria-hidden="true" />
        <span className="sr-only">{t('chat.noAnswer.title')}</span>
      </button>
      {value ? (
        <span className="flex items-center gap-0.5 whitespace-nowrap text-[0.6875rem] text-accent-soft">
          {/* "Reminder in 1 hour if no answer", for the box's choice once made. */}
          <span role="status">{t(`chat.noAnswer.note.${value}`)}</span>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={t('chat.noAnswer.dont')}
            className="inline-flex size-5 items-center justify-center rounded text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            <XIcon size={12} aria-hidden="true" />
          </button>
        </span>
      ) : null}
      {open ? (
        <div
          id={panelId}
          className="absolute bottom-full left-0 z-30 mb-2 w-60 rounded-lg border border-line bg-raised p-1.5 shadow-xl"
        >
          <Choices
            chosen={value}
            onChoose={(after) => {
              onChange(after === value ? null : after);
              close();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
