'use client';

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { SURVEY_PROMPT_MAX, SURVEY_QUESTION_KINDS, type SurveyQuestionKind } from '@robis/shared';
import { useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { INPUT } from '../meetings/meeting-form-parts.tsx';
import { blankQuestion, type DraftQuestion, mayAddQuestion, moved } from './survey-model.ts';

const SMALL = 'min-h-6';

/**
 * A new survey's questions, in order: each one's words, its kind (a
 * rating from 1 to 5, or a written answer) and whether it must be
 * answered, with buttons to move it up or down and to remove it. Each
 * button's name begins with its own words and then says which question.
 */
export function QuestionsEditor({
  questions,
  onChange,
}: {
  questions: readonly DraftQuestion[];
  onChange: (questions: DraftQuestion[]) => void;
}) {
  const { t } = useT();
  // Said to a screen reader after a move: where the question is now.
  const [said, setSaid] = useState('');
  const move = (index: number, by: -1 | 1) => {
    onChange(moved(questions, index, by));
    setSaid(t('surveys.form.movedTo', { n: index + by + 1 }));
  };
  const change = (index: number, edit: Partial<DraftQuestion>) =>
    onChange(questions.map((question, i) => (i === index ? { ...question, ...edit } : question)));
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-medium text-muted">
        {t('surveys.form.questions')}{' '}
        <span className="tabular-nums text-faint">{questions.length}</span>
      </legend>
      <ol className="space-y-2">
        {questions.map((question, index) => (
          <QuestionRow
            key={question.key}
            question={question}
            n={index + 1}
            last={index === questions.length - 1}
            onEdit={(edit) => change(index, edit)}
            onMove={(by) => move(index, by)}
            onRemove={() => onChange(questions.filter((_, i) => i !== index))}
          />
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      {mayAddQuestion(questions) ? (
        <Button
          size="sm"
          variant="ghost"
          className={SMALL}
          onClick={() => onChange([...questions, blankQuestion()])}
        >
          <PlusIcon aria-hidden="true" size={14} />
          {t('surveys.form.add')}
        </Button>
      ) : (
        <p className="text-xs text-faint">{t('surveys.form.max')}</p>
      )}
    </fieldset>
  );
}

function QuestionRow({
  question,
  n,
  last,
  onEdit,
  onMove,
  onRemove,
}: {
  question: DraftQuestion;
  n: number;
  last: boolean;
  onEdit: (edit: Partial<DraftQuestion>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const promptId = useId();
  const kindId = useId();
  return (
    <li data-survey-question={n} className="space-y-2 rounded-lg border border-line/70 p-3">
      <label htmlFor={promptId} className="block text-xs font-medium text-muted">
        {t('surveys.form.question', { n })}
      </label>
      <textarea
        id={promptId}
        value={question.prompt}
        maxLength={SURVEY_PROMPT_MAX}
        rows={2}
        onChange={(event) => onEdit({ prompt: event.target.value })}
        className={`${INPUT} resize-y`}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={kindId} className="sr-only">
          {t('surveys.form.kindOf', { n })}
        </label>
        <select
          id={kindId}
          value={question.kind}
          onChange={(event) => onEdit({ kind: event.target.value as SurveyQuestionKind })}
          className={`${INPUT} w-auto max-w-full`}
        >
          {SURVEY_QUESTION_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`surveys.form.kind.${kind}`)}
            </option>
          ))}
        </select>
        <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            checked={question.required}
            onChange={(event) => onEdit({ required: event.target.checked })}
            className="accent-accent"
          />
          {t('surveys.form.required')}
        </label>
      </div>
      <div className="flex flex-wrap gap-1">
        <MoveButton n={n} up disabled={n === 1} onMove={onMove} />
        <MoveButton n={n} up={false} disabled={last} onMove={onMove} />
        <Button
          size="sm"
          variant="ghost"
          className={SMALL}
          aria-label={t('surveys.form.removeLabel', { n })}
          onClick={onRemove}
        >
          <TrashIcon aria-hidden="true" size={14} />
          {t('surveys.form.remove')}
        </Button>
      </div>
    </li>
  );
}

function MoveButton({
  n,
  up,
  disabled,
  onMove,
}: {
  n: number;
  up: boolean;
  disabled: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  const { t } = useT();
  const Mark = up ? ArrowUpIcon : ArrowDownIcon;
  return (
    <Button
      size="sm"
      variant="ghost"
      className={SMALL}
      disabled={disabled}
      aria-label={t(up ? 'surveys.form.moveUpLabel' : 'surveys.form.moveDownLabel', { n })}
      onClick={() => onMove(up ? -1 : 1)}
    >
      <Mark aria-hidden="true" size={14} />
      {t(up ? 'surveys.form.moveUp' : 'surveys.form.moveDown')}
    </Button>
  );
}
