'use client';

import { QuestionIcon, XIcon } from '@phosphor-icons/react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { WordedDate } from '../../components/ui/worded-date.tsx';
import { localToday, quickDueDays } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePeople } from '../../lib/use-people.ts';
import type { ChatMessage } from '../chat/types.ts';
import { askChoices, defaultAskee } from './ask-model.ts';
import { useAskMessage } from './use-asks.ts';

/**
 * Ask: turn a message into a question or a request for one member, the
 * person it @names unless another is picked, needed by a day if there is
 * one. Opened from the message's menu (a right click, a long press, the
 * menu key); it opens under the message, the width of the conversation,
 * so it reads the same on a phone as on a laptop. Offered while the
 * message is not already asked of someone.
 */
export function AskFromMessage({
  workspaceId,
  message,
  myId,
}: {
  workspaceId: string;
  message: ChatMessage;
  myId: string | null;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  if (message.ask?.state === 'open') return null;
  if (!open) {
    return (
      <button
        type="button"
        aria-expanded={false}
        onClick={() => setOpen(true)}
        // Out of the row's flow, so it never narrows the words on a phone;
        // seen when a keyboard reaches it, pressed by the menu otherwise.
        className="pointer-events-none absolute bottom-0 right-1 z-10 whitespace-nowrap rounded border border-line bg-raised px-1.5 py-0.5 text-[0.625rem] text-muted opacity-0 transition-opacity focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('ask.someone')}
      </button>
    );
  }
  return (
    <AskPanel
      workspaceId={workspaceId}
      message={message}
      myId={myId}
      onClose={() => setOpen(false)}
    />
  );
}

function AskPanel({
  workspaceId,
  message,
  myId,
  onClose,
}: {
  workspaceId: string;
  message: ChatMessage;
  myId: string | null;
  onClose: () => void;
}) {
  const { t } = useT();
  const { list } = usePeople(workspaceId);
  const choices = askChoices(list, myId);
  const named = defaultAskee(message.body, list, myId);
  const [picked, setPicked] = useState<string | null>(null);
  const [dueOn, setDueOn] = useState<string | null>(null);
  const ask = useAskMessage(workspaceId, message.channelId);
  const field = useId();
  const select = useRef<HTMLSelectElement>(null);
  const askedOfId = picked ?? named ?? '';
  const person = choices.find((member) => member.userId === askedOfId);

  // Straight to who, so a keyboard picks and presses Ask without hunting.
  useEffect(() => {
    select.current?.focus({ preventScroll: true });
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!askedOfId) return;
    ask.mutate({ messageId: message.id, askedOfId, dueOn }, { onSuccess: onClose });
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      aria-label={t('ask.aboutMessage')}
      // Under the message, from its words' edge (past the avatar) on a wider screen.
      className="pop-in mt-2 basis-full rounded-xl border border-accent/30 bg-accent/[0.06] p-3 sm:ml-11 sm:max-w-md sm:p-4"
    >
      <div className="flex items-center gap-2">
        <QuestionIcon aria-hidden="true" weight="bold" className="h-4 w-4 text-accent-soft" />
        <h3 className="text-sm font-semibold text-content">{t('ask.someone')}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('ask.close')}
          className="-my-2 -mr-2 ml-auto grid h-11 w-11 place-items-center rounded-full text-faint transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:my-0 sm:mr-0 sm:h-7 sm:w-7"
        >
          <XIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-muted">{t('ask.told')}</p>

      <label htmlFor={field} className="mt-3 block text-xs font-medium text-muted">
        {t('ask.of')}
      </label>
      <select
        id={field}
        ref={select}
        value={askedOfId}
        onChange={(event) => setPicked(event.target.value)}
        required
        className="mt-1 w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <option value="" disabled>
          {t('ask.pick')}
        </option>
        {choices.map((member) => (
          <option key={member.userId} value={member.userId}>
            {member.name}
          </option>
        ))}
      </select>

      <NeededBy dueOn={dueOn} onChange={setDueOn} />

      {ask.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(ask.error as Error).message}
        </p>
      ) : null}
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-md px-3 text-sm text-muted transition-colors hover:text-content sm:min-h-0 sm:py-1.5"
        >
          {t('ask.cancel')}
        </button>
        <button
          type="submit"
          disabled={!askedOfId || ask.isPending}
          className="min-h-11 rounded-md bg-accent px-3 text-sm font-medium text-accent-contrast transition-colors hover:bg-accent-hover disabled:opacity-50 sm:min-h-0 sm:py-1.5"
        >
          {person ? t('ask.askName', { name: person.name.split(' ')[0] ?? '' }) : t('ask.ask')}
        </button>
      </div>
    </form>
  );
}

/**
 * The day it is needed by, if there is one: a date, the days picked most
 * one tap each (today, tomorrow, Friday, Monday), and Clear. The field has
 * the panel's whole width, so a narrow chat dock never cuts the date short.
 */
function NeededBy({
  dueOn,
  onChange,
}: {
  dueOn: string | null;
  onChange: (dueOn: string | null) => void;
}) {
  const { t, locale } = useT();
  const field = useId();
  return (
    <div className="mt-3">
      <span className="flex items-baseline justify-between gap-2">
        <label htmlFor={field} className="text-xs font-medium text-muted">
          {t('ask.neededBy')}
        </label>
        {dueOn ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="-my-3 inline-flex min-h-11 items-center rounded px-1.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:my-0 sm:min-h-0 sm:py-0.5"
          >
            {t('ask.clear')}
          </button>
        ) : null}
      </span>
      <WordedDate
        id={field}
        box="mt-1"
        words={t('ask.noDay')}
        value={dueOn ?? ''}
        onChange={(event) => {
          // A day half typed reads as empty; only a whole day, or the field emptied, counts.
          if (!event.target.value && event.target.validity.badInput) return;
          onChange(event.target.value || null);
        }}
        className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      <fieldset aria-label={t('issue.quickDays')} className="mt-1.5 flex flex-wrap gap-1">
        {quickDueDays(localToday(), locale).map(({ label, day }) => (
          <button
            key={label}
            type="button"
            aria-pressed={dueOn === day}
            title={day}
            onClick={() => onChange(dueOn === day ? null : day)}
            className="min-h-9 rounded-full border border-line px-2.5 text-xs text-muted transition-colors hover:border-accent/60 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-pressed:border-accent aria-pressed:bg-accent/15 aria-pressed:text-content sm:min-h-0 sm:py-0.5"
          >
            {label}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
