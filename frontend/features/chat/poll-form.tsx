'use client';

import { PlusIcon, XIcon } from '@phosphor-icons/react';
import {
  ROOM_POLL_OPTION_MAX_LENGTH,
  ROOM_POLL_OPTIONS_MAX,
  ROOM_POLL_OPTIONS_MIN,
  ROOM_POLL_QUESTION_MAX_LENGTH,
} from '@robis/shared';
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { toLocalInputValue } from '../../lib/time.ts';
import {
  filledAnswers,
  POLL_CLOSE_CHOICES,
  type PollCloseChoice,
  pollClosesAt,
  pollDraftProblem,
  pollPickStart,
} from './poll-model.ts';
import { useStartPoll } from './use-room-polls.ts';

/**
 * Start a poll in a room, from beside the message box: a question, two to
 * ten answers (empty boxes are left out), whether people can pick more than
 * one, and when it closes. Opens on the question; Escape or Cancel puts it
 * away; started, it arrives in the room as a message and the panel goes.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft';

/**
 * The poll panel for a room's chat view: the toggle for the button beside
 * the message box, the panel itself while it is open (in the room it was
 * opened in, while the reader may write there), and the view it sits in,
 * so the focus goes back to the button once the panel has gone.
 */
export function usePollPanel(
  workspaceId: string,
  channel: { id: string; name: string } | null,
  canWrite: boolean,
) {
  const [openIn, setOpenIn] = useState<string | null>(null);
  const view = useRef<HTMLElement>(null);
  const done = useCallback(() => {
    setOpenIn(null);
    requestAnimationFrame(() =>
      view.current?.querySelector<HTMLButtonElement>('[data-poll-button]')?.focus(),
    );
  }, []);
  if (!channel) return { view, toggle: null, panel: null };
  const open = openIn === channel.id;
  return {
    view,
    toggle: { open, onToggle: () => (open ? done() : setOpenIn(channel.id)) },
    panel:
      open && canWrite ? (
        <PollForm
          workspaceId={workspaceId}
          channelId={channel.id}
          channelName={channel.name}
          onDone={done}
        />
      ) : null,
  };
}

/** What went wrong starting it, for a person to read. */
function failureOf(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError) return error.message;
  return 'Could not start the poll. Check your connection and try again.';
}

function PollForm({
  workspaceId,
  channelId,
  channelName,
  onDone,
}: {
  workspaceId: string;
  channelId: string;
  channelName: string;
  /** Started or cancelled: the panel goes and the message box has the focus again. */
  onDone: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<string[]>(() =>
    Array.from({ length: ROOM_POLL_OPTIONS_MIN }, () => ''),
  );
  const [multiple, setMultiple] = useState(false);
  const [close, setClose] = useState<PollCloseChoice>('never');
  const [closeAt, setCloseAt] = useState('');
  // A problem is shown once a start was tried, not while it is being written.
  const [tried, setTried] = useState(false);
  const start = useStartPoll(workspaceId, channelId);
  const titleId = useId();
  const closeId = useId();
  const questionBox = useRef<HTMLInputElement>(null);
  const answerBoxes = useRef<(HTMLInputElement | null)[]>([]);
  // The answer box just added, to put the caret in once it is drawn.
  const [added, setAdded] = useState<number | null>(null);

  useEffect(() => {
    questionBox.current?.focus();
  }, []);
  useEffect(() => {
    if (added !== null) answerBoxes.current[added]?.focus();
  }, [added]);

  const problem = pollDraftProblem({ question, answers, close, closeAt }, new Date());
  const failure = failureOf(start.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (problem || start.isPending) return;
    const closesAt = pollClosesAt(close, closeAt, new Date());
    start.mutate(
      {
        question: question.trim(),
        options: filledAnswers(answers),
        multiple,
        closesAt: closesAt ? closesAt.toISOString() : null,
      },
      { onSuccess: onDone },
    );
  }

  return (
    <form
      aria-labelledby={titleId}
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onDone();
      }}
      data-poll-form
      className="space-y-3 border-t border-line bg-raised px-4 py-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={titleId} className="text-sm font-semibold text-content">
          New poll in #{channelName}
        </h3>
        <button
          type="button"
          onClick={onDone}
          aria-label="Cancel the poll"
          className="inline-flex size-7 items-center justify-center rounded-md text-faint hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <XIcon size={14} aria-hidden="true" />
        </button>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted">Question</span>
        <input
          ref={questionBox}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={ROOM_POLL_QUESTION_MAX_LENGTH}
          placeholder="What should we ask?"
          autoComplete="off"
          name="question"
          className={FIELD}
        />
      </label>

      <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
        <legend className="mb-1 text-xs font-medium text-muted">
          Answers, {ROOM_POLL_OPTIONS_MIN} to {ROOM_POLL_OPTIONS_MAX}
        </legend>
        {answers.map((answer, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: answer boxes are only ever added or removed by position.
          <div key={index} className="flex items-center gap-1.5">
            <input
              ref={(element) => {
                answerBoxes.current[index] = element;
              }}
              value={answer}
              onChange={(event) =>
                setAnswers((was) => was.map((it, at) => (at === index ? event.target.value : it)))
              }
              maxLength={ROOM_POLL_OPTION_MAX_LENGTH}
              aria-label={`Answer ${index + 1}`}
              placeholder={`Answer ${index + 1}`}
              autoComplete="off"
              className={FIELD}
            />
            {answers.length > ROOM_POLL_OPTIONS_MIN ? (
              <button
                type="button"
                onClick={() => setAnswers((was) => was.filter((_, at) => at !== index))}
                aria-label={`Remove answer ${index + 1}`}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-faint hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <XIcon size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ))}
        {answers.length < ROOM_POLL_OPTIONS_MAX ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setAnswers((was) => [...was, '']);
              setAdded(answers.length);
            }}
          >
            <PlusIcon size={12} aria-hidden="true" />
            Add an answer
          </Button>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            checked={multiple}
            onChange={(event) => setMultiple(event.target.checked)}
            className="size-4 accent-accent"
          />
          People can pick more than one
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={closeId} className="text-sm text-content">
            Closes
          </label>
          <select
            id={closeId}
            value={close}
            onChange={(event) => {
              const next = event.target.value as PollCloseChoice;
              setClose(next);
              if (next === 'at' && !closeAt) setCloseAt(pollPickStart(new Date()));
            }}
            className="rounded-md border border-line bg-surface px-2 py-1 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
          >
            {POLL_CLOSE_CHOICES.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
          {close === 'at' ? (
            <input
              type="datetime-local"
              value={closeAt}
              min={toLocalInputValue(new Date())}
              onChange={(event) => setCloseAt(event.target.value)}
              aria-label="Closing time"
              className="rounded-md border border-line bg-surface px-2 py-1 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
            />
          ) : null}
        </div>
      </div>

      {tried && problem ? <InlineError>{problem}</InlineError> : null}
      {failure ? <InlineError>{failure}</InlineError> : null}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={start.isPending}>
          {start.isPending ? 'Starting…' : 'Start poll'}
        </Button>
      </div>
    </form>
  );
}
