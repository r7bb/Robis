'use client';

import { bestTimePollOption, type TimePollAnswer } from '@robis/shared';
import { useId, useState } from 'react';
import { Pill } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { formatDay, formatTime } from '../../../lib/time.ts';
import { answeredCount } from './time-poll-model.ts';
import { type TimePoll, useAnswerTimePoll, useManageTimePoll } from './use-time-polls.ts';

type Option = TimePoll['options'][number];

const CHOICES: { value: TimePollAnswer; label: MessageKey }[] = [
  { value: 'yes', label: 'timePoll.yes' },
  { value: 'maybe', label: 'timePoll.maybe' },
  { value: 'no', label: 'timePoll.no' },
];

const SMALL =
  'inline-flex min-h-6 shrink-0 items-center rounded-md px-2 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/** A time as the reader reads it, in their own zone. */
const whenOf = (startsAt: string) => `${formatDay(startsAt)}, ${formatTime(startsAt)}`;

/** Your Yes, If need be or No for one time, as three pressed-or-not buttons. */
function Choice({
  when,
  mine,
  busy,
  onAnswer,
}: {
  when: string;
  mine: TimePollAnswer | undefined;
  busy: boolean;
  onAnswer: (answer: TimePollAnswer) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="flex gap-px rounded-md border border-line/70 bg-surface p-0.5">
      <legend className="sr-only">{t('timePoll.yourAnswer', { when })}</legend>
      {CHOICES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={mine === choice.value}
          disabled={busy}
          onClick={() => onAnswer(choice.value)}
          className={`min-h-6 rounded px-2 py-0.5 text-[0.6875rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
            mine === choice.value
              ? 'bg-accent/20 font-medium text-accent-soft'
              : 'text-faint hover:text-content'
          }`}
        >
          {t(choice.label)}
        </button>
      ))}
    </fieldset>
  );
}

/** One candidate time: when, its tallies, your answer, and for the maker the button that settles it. */
function OptionRow({
  poll,
  option,
  best,
  answerFor,
  onSchedule,
  scheduling,
}: {
  poll: TimePoll;
  option: Option;
  best: boolean;
  answerFor: { mine: TimePollAnswer | undefined; busy: boolean; send: (a: TimePollAnswer) => void };
  onSchedule: () => void;
  scheduling: boolean;
}) {
  const { t } = useT();
  const when = whenOf(String(option.startsAt));
  const open = poll.closedAt === null;
  const ahead = new Date(option.startsAt).getTime() > Date.now();
  return (
    <li
      className={`space-y-1.5 rounded-md border px-2.5 py-2 ${
        best ? 'border-accent/60 bg-accent/10' : 'border-line/60'
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <p className="text-sm tabular-nums text-content">
          {when}
          {best ? (
            <span className="ml-2 text-[0.6875rem] font-medium text-accent-soft">
              {t('timePoll.best')}
            </span>
          ) : null}
        </p>
        <p className="text-[0.6875rem] tabular-nums text-faint">
          {t('timePoll.tally', { yes: option.yes, maybe: option.maybe, no: option.no })}
        </p>
      </div>
      {open ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {poll.asked ? (
            <Choice
              when={when}
              mine={answerFor.mine}
              busy={answerFor.busy}
              onAnswer={answerFor.send}
            />
          ) : null}
          {poll.canClose && ahead ? (
            <button
              type="button"
              onClick={onSchedule}
              disabled={scheduling}
              aria-label={t('timePoll.scheduleLabel', { when })}
              className={`${SMALL} ml-auto font-medium text-accent-soft hover:bg-accent/10`}
            >
              {t('timePoll.schedule')}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Close and delete, for the poll's maker or an admin; deleting asks once more first. */
function PollActions({
  open,
  busy,
  onClose,
  onDelete,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onDelete: () => void;
}) {
  const { t } = useT();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {open ? (
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className={`${SMALL} text-muted hover:bg-content/5`}
        >
          {t('timePoll.close')}
        </button>
      ) : null}
      {confirming ? (
        <>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className={`${SMALL} text-muted hover:bg-content/5`}
          >
            {t('timePoll.keep')}
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className={`${SMALL} font-medium text-danger-soft hover:bg-danger/10`}
          >
            {t('timePoll.deleteConfirm')}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={`${SMALL} text-faint hover:text-danger-soft`}
        >
          {t('timePoll.delete')}
        </button>
      )}
    </div>
  );
}

/** A poll, as the people asked answer it and its maker settles it. */
export function TimePollCard({ workspaceId, poll }: { workspaceId: string; poll: TimePoll }) {
  const { t, plural } = useT();
  const headingId = useId();
  const answer = useAnswerTimePoll(workspaceId, poll.id);
  const manage = useManageTimePoll(workspaceId, poll.id);
  const best = poll.closedAt === null ? bestTimePollOption(poll.options) : null;
  const mine = new Map(poll.myAnswers.map((one) => [one.optionId, one.answer]));
  const pending = answer.isPending ? answer.variables : undefined;
  const answered = answeredCount(poll.people);

  return (
    <article
      aria-labelledby={headingId}
      className="rounded-lg border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id={headingId} className="min-w-0 flex-1 break-words text-sm font-semibold">
          {poll.title}
        </h3>
        {poll.closedAt ? (
          <Pill>{poll.meetingId ? t('timePoll.scheduled') : t('timePoll.closed')}</Pill>
        ) : null}
      </div>
      <p className="mt-0.5 text-xs tabular-nums text-muted">
        {poll.createdByName ? `${t('timePoll.askedBy', { name: poll.createdByName })} · ` : ''}
        {t('meeting.minutes', { count: poll.durationMinutes })} ·{' '}
        {plural('timePoll.answered', answered, { total: poll.people.length })}
      </p>
      {poll.note ? (
        <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted">
          {poll.note}
        </p>
      ) : null}
      {poll.meetingId ? (
        <a
          href={`#meeting-${poll.meetingId}`}
          className="mt-2 inline-flex min-h-6 items-center text-xs text-accent-soft underline-offset-2 hover:underline"
        >
          {t('timePoll.openMeeting')}
        </a>
      ) : null}

      <ol className="mt-3 space-y-1.5">
        {poll.options.map((option) => (
          <OptionRow
            key={option.id}
            poll={poll}
            option={option}
            best={option.id === best}
            answerFor={{
              mine: pending?.optionId === option.id ? pending.answer : mine.get(option.id),
              busy: pending?.optionId === option.id,
              send: (value) => answer.mutate({ optionId: option.id, answer: value }),
            }}
            scheduling={manage.isPending}
            onSchedule={() => manage.mutate({ kind: 'schedule', optionId: option.id })}
          />
        ))}
      </ol>

      {answer.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {t('timePoll.answerFailed')}
        </p>
      ) : null}
      {manage.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {t('timePoll.manageFailed')}
        </p>
      ) : null}
      {poll.canClose ? (
        <div className="mt-3 border-t border-line/60 pt-2">
          <PollActions
            open={poll.closedAt === null}
            busy={manage.isPending}
            onClose={() => manage.mutate({ kind: 'close' })}
            onDelete={() => manage.mutate({ kind: 'delete' })}
          />
        </div>
      ) : null}
    </article>
  );
}
