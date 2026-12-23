'use client';

import { durationText, ESTIMATE_MINUTES_MAX, parseDuration } from '@robis/shared';
import { useEffect, useId, useState } from 'react';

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
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        <input
          type="text"
          inputMode="text"
          autoComplete="off"
          value={typed}
          placeholder="None"
          disabled={!canEdit}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
            }
          }}
          aria-label="Estimate"
          aria-invalid={problem || undefined}
          aria-describedby={problem ? problemId : undefined}
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60"
        />
        {estimateMinutes && canEdit ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Clear the estimate"
            className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
          >
            Clear
          </button>
        ) : null}
      </span>
      {problem ? (
        <span id={problemId} role="alert" className="text-xs text-danger-soft">
          Type it as 3h, 1h 30m or 90m, up to 500 hours.
        </span>
      ) : null}
    </span>
  );
}
