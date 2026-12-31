'use client';

import { RESOLUTION_ANSWERS, RESOLUTION_INTEREST_NOTE_MAX } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ANSWER_WORDS } from './resolution-model.ts';
import { type FixedSeat, type Resolution, useAnswerResolution } from './use-resolutions.ts';

const TOGGLE =
  'min-h-6 rounded px-2.5 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

type Answer = ReturnType<typeof useAnswerResolution>;

/** Declaring an interest for a seat: a short note if wanted, then once more to be sure. */
function DeclareForm({
  seat,
  answer,
  onDone,
}: {
  seat: FixedSeat;
  answer: Answer;
  onDone: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [note, setNote] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    answer.mutate(
      { seatId: seat.seatId, declare: true, note: note.trim() ? note : null },
      { onSuccess: onDone },
    );
  };
  return (
    <form onSubmit={submit} className="space-y-2 rounded-md border border-line/70 p-2.5">
      <label htmlFor={`${id}-note`} className="block text-xs font-medium text-muted">
        {t('resolutions.declare.note')}
      </label>
      <input
        id={`${id}-note`}
        type="text"
        maxLength={RESOLUTION_INTEREST_NOTE_MAX}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      <p className="text-pretty text-xs text-faint">{t('resolutions.declare.hint')}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={answer.isPending}
          aria-label={t('resolutions.declare.confirmLabel', { seat: seat.seatName })}
        >
          {t('resolutions.declare.confirm')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t('resolutions.form.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** Why an answer was refused, in plain words. */
function refusedWords(error: unknown) {
  if (error instanceof ApiError && error.code === 'closed') return 'resolutions.answer.closed';
  return 'resolutions.answer.failed';
}

/** Your answer for one seat: Agree, Disagree or Abstain as pressed-or-not buttons, or a declaration. */
function SeatAnswer({
  workspaceId,
  resolution,
  seat,
}: {
  workspaceId: string;
  resolution: Resolution;
  seat: FixedSeat;
}) {
  const { t } = useT();
  const answer = useAnswerResolution(workspaceId, resolution.id);
  const [declaring, setDeclaring] = useState(false);
  // An interest is its declarer's own: an earlier holder's leaves this one free to answer.
  if (seat.declared && seat.answeredById === seat.holderId) {
    return (
      <p className="text-xs text-muted">{t('resolutions.declare.done', { seat: seat.seatName })}</p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <fieldset className="flex gap-px rounded-md border border-line/70 bg-surface p-0.5">
          <legend className="sr-only">
            {t('resolutions.answer.legend', { seat: seat.seatName })}
          </legend>
          {RESOLUTION_ANSWERS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={seat.answer === value}
              aria-label={t('resolutions.answer.asSeat', {
                answer: t(ANSWER_WORDS[value]),
                seat: seat.seatName,
              })}
              disabled={answer.isPending}
              onClick={() => answer.mutate({ seatId: seat.seatId, answer: value })}
              className={`${TOGGLE} ${
                seat.answer === value
                  ? 'bg-accent/20 font-medium text-accent-soft'
                  : 'text-muted hover:text-content'
              }`}
            >
              {t(ANSWER_WORDS[value])}
            </button>
          ))}
        </fieldset>
        {declaring ? null : (
          <Button size="sm" variant="ghost" onClick={() => setDeclaring(true)}>
            {t('resolutions.declare.open')}
          </Button>
        )}
      </div>
      {declaring ? (
        <DeclareForm seat={seat} answer={answer} onDone={() => setDeclaring(false)} />
      ) : null}
      {answer.isError ? <InlineError>{t(refusedWords(answer.error))}</InlineError> : null}
    </div>
  );
}

/** The seats you hold on an open resolution, each with its answer. Nothing when you hold none. */
export function YourAnswers({
  workspaceId,
  resolution,
}: {
  workspaceId: string;
  resolution: Resolution;
}) {
  const { t } = useT();
  const yours = resolution.seats.filter((seat) => resolution.yourSeats.includes(seat.seatId));
  if (resolution.state !== 'open' || yours.length === 0) return null;
  return (
    <section
      aria-label={t('resolutions.yourAnswer')}
      className="space-y-3 rounded-lg bg-content/[0.03] px-3 py-2.5"
    >
      {yours.map((seat) => (
        <div key={seat.seatId} className="space-y-1.5">
          <p className="text-xs font-medium text-muted">
            {t('resolutions.answer.forSeat', { seat: seat.seatName })}
          </p>
          <SeatAnswer workspaceId={workspaceId} resolution={resolution} seat={seat} />
        </div>
      ))}
    </section>
  );
}
