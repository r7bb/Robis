'use client';

import { durationText, ESTIMATE_MINUTES_MAX, parseDuration } from '@robis/shared';
import { useEffect, useId, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { VALUE_CHIP, VALUE_FIELD } from './property-look.ts';

/**
 * An issue's estimate, typed as time is logged ("3h", "1h 30m", "90m"),
 * saved when the field is left or Enter is pressed, and cleared on its own.
 * Something it cannot read stays in the field with the reason beside it,
 * rather than being thrown away.
 */
export function EstimateField({
  estimateMinutes,
  canEdit,
  onChange,
}: {
  estimateMinutes: number | null;
  canEdit: boolean;
  onChange: (estimateMinutes: number | null) => void;
}) {
  const { t } = useT();
  const shown = estimateMinutes ? durationText(estimateMinutes) : '';
  const [typed, setTyped] = useState(shown);
  const [problem, setProblem] = useState(false);
  // Its own id, as the peek and the issue page can both hold an estimate field.
  const problemId = useId();
  // Another tab, or someone else, may change it: follow unless mid-edit.
  useEffect(() => {
    setTyped(shown);
    setProblem(false);
  }, [shown]);

  function commit() {
    const text = typed.trim();
    if (text === shown) return;
    if (!text) {
      setProblem(false);
      onChange(null);
      return;
    }
    const minutes = parseDuration(text, ESTIMATE_MINUTES_MAX);
    if (minutes === null) {
      setProblem(true);
      return;
    }
    setProblem(false);
    onChange(minutes);
  }

  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex min-w-0 items-center gap-1">
        <input
          type="text"
          inputMode="text"
          autoComplete="off"
          value={typed}
          placeholder={t('issue.estimateNone')}
          disabled={!canEdit}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
            }
          }}
          aria-label={t('issue.prop.estimate')}
          aria-invalid={problem || undefined}
          aria-describedby={problem ? problemId : undefined}
          className={`${VALUE_FIELD} min-w-0 flex-1`}
        />
        {estimateMinutes && canEdit ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={t('issue.clearEstimate')}
            className={VALUE_CHIP}
          >
            {t('issue.clear')}
          </button>
        ) : null}
      </span>
      {problem ? (
        <span id={problemId} role="alert" className="px-2 text-xs text-danger-soft">
          {t('issue.estimateHint')}
        </span>
      ) : null}
    </span>
  );
}
