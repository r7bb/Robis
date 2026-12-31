'use client';

import { SURVEY_ANSWER_MAX, SURVEY_RATINGS } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { INPUT } from '../meetings/meeting-form-parts.tsx';
import { answersOf, type Draft, firstUnanswered } from './survey-model.ts';
import { type SurveyPage, useSurveyAction } from './use-surveys.ts';

type Question = SurveyPage['questions'][number];

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * The survey's questions to answer, once: each rating a group of five
 * radio buttons from 1, strongly disagree, to 5, strongly agree (the
 * arrow keys move between them), each written question a text box. Says
 * before sending that the name is not kept with the answers.
 */
export function AnswerForm({
  workspaceId,
  survey,
  onSent,
}: {
  workspaceId: string;
  survey: SurveyPage;
  onSent: () => void;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState<Draft>({});
  const [tried, setTried] = useState(false);
  const send = useSurveyAction(workspaceId, survey.id);
  const missing = firstUnanswered(survey.questions, draft);
  const set = (questionId: string, value: number | string) =>
    setDraft((now) => ({ ...now, [questionId]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (send.isPending || missing !== null) return;
    const body = { answers: answersOf(survey.questions, draft) };
    send.mutate({ kind: 'answer', body }, { onSuccess: onSent });
  }

  const error = failure(send.error, t('surveys.failed'));
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby="survey-answer-heading"
      className="space-y-5 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <div className="space-y-1">
        <h2 id="survey-answer-heading" className="text-sm font-semibold text-content">
          {t('surveys.answer.heading')}
        </h2>
        <p className="text-xs text-muted">{t('surveys.answer.lead')}</p>
      </div>
      <ol className="space-y-5">
        {survey.questions.map((question, index) => (
          <li key={question.id}>
            {question.kind === 'rating' ? (
              <RatingQuestion
                question={question}
                n={index + 1}
                value={draft[question.id]}
                onPick={(rating) => set(question.id, rating)}
              />
            ) : (
              <TextQuestion
                question={question}
                n={index + 1}
                value={draft[question.id]}
                onWrite={(text) => set(question.id, text)}
              />
            )}
          </li>
        ))}
      </ol>
      {tried && missing !== null ? (
        <InlineError>{t('surveys.answer.missing', { n: missing })}</InlineError>
      ) : null}
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-4">
        <p className="max-w-sm text-xs text-faint">{t('surveys.answer.once')}</p>
        <Button type="submit" variant="primary" disabled={send.isPending}>
          {t(send.isPending ? 'surveys.answer.sending' : 'surveys.answer.send')}
        </Button>
      </div>
    </form>
  );
}

/** "Question 3", and "Optional" when it need not be answered. */
function QuestionLabel({ question, n }: { question: Question; n: number }) {
  const { t } = useT();
  return (
    <>
      <span className="block text-xs font-medium text-muted">
        {t('surveys.form.question', { n })}
        {question.required ? '' : `, ${t('surveys.answer.optional')}`}
      </span>
      <span className="mt-0.5 block text-pretty break-words text-sm text-content">
        {question.prompt}
      </span>
    </>
  );
}

const SCALE_END: Partial<Record<number, 'surveys.answer.disagree' | 'surveys.answer.agree'>> = {
  1: 'surveys.answer.disagree',
  5: 'surveys.answer.agree',
};

function RatingQuestion({
  question,
  n,
  value,
  onPick,
}: {
  question: Question;
  n: number;
  value: number | string | undefined;
  onPick: (rating: number) => void;
}) {
  const { t } = useT();
  const name = useId();
  return (
    <fieldset data-survey-rating={n}>
      <legend className="mb-2">
        <QuestionLabel question={question} n={n} />
      </legend>
      <div className="grid grid-cols-5 gap-1.5">
        {SURVEY_RATINGS.map((rating) => {
          const end = SCALE_END[rating];
          return (
            <label key={rating} className="flex min-w-0 cursor-pointer flex-col items-center gap-1">
              <input
                type="radio"
                name={name}
                value={rating}
                checked={value === rating}
                onChange={() => onPick(rating)}
                className="peer sr-only"
              />
              <span className="flex h-11 w-full items-center justify-center rounded-lg border border-line bg-surface text-sm font-medium tabular-nums text-content transition-colors peer-checked:border-content peer-checked:bg-content peer-checked:text-surface peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 peer-focus-visible:ring-offset-1">
                {rating}
              </span>
              {end ? (
                <span className="text-center text-[0.6875rem] leading-tight text-muted">
                  {t(end)}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function TextQuestion({
  question,
  n,
  value,
  onWrite,
}: {
  question: Question;
  n: number;
  value: number | string | undefined;
  onWrite: (text: string) => void;
}) {
  const id = useId();
  return (
    <div data-survey-text={n}>
      <label htmlFor={id} className="mb-2 block">
        <QuestionLabel question={question} n={n} />
      </label>
      <textarea
        id={id}
        value={typeof value === 'string' ? value : ''}
        maxLength={SURVEY_ANSWER_MAX}
        rows={4}
        onChange={(event) => onWrite(event.target.value)}
        className={`${INPUT} resize-y`}
      />
    </div>
  );
}
