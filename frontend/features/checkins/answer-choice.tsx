'use client';

import { CHECKIN_ANSWERS, type CheckinAnswer } from '@robis/shared';
import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';

export const ANSWER_WORDS = {
  yes: 'checkins.answer.yes',
  partly: 'checkins.answer.partly',
  no: 'checkins.answer.no',
} as const;

/**
 * Yes, partly or no, as three radio buttons drawn as one segmented
 * control: for a teammate, for yourself, and in practice. Arrow keys move
 * between them as radios do; each is a full touch target on a phone.
 */
export function AnswerChoice({
  value,
  onChange,
  disabled = false,
  className = '',
}: {
  value: CheckinAnswer | null;
  onChange: (answer: CheckinAnswer) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const name = useId();
  return (
    <div
      className={`grid grid-cols-3 gap-1 rounded-lg border border-line bg-surface p-1 ${className}`}
    >
      {CHECKIN_ANSWERS.map((answer) => (
        <label
          key={answer}
          className={`flex min-h-11 items-center justify-center rounded-md px-3 text-xs font-medium transition-colors duration-[var(--micro)] ease-[var(--ease)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft motion-reduce:transition-none sm:min-h-8 ${
            value === answer ? 'bg-raised text-content shadow-card' : 'text-muted'
          } ${disabled ? 'cursor-default' : 'cursor-pointer hover:text-content'}`}
        >
          <input
            type="radio"
            name={name}
            value={answer}
            checked={value === answer}
            disabled={disabled}
            onChange={() => onChange(answer)}
            className="sr-only"
          />
          {t(ANSWER_WORDS[answer])}
        </label>
      ))}
    </div>
  );
}
