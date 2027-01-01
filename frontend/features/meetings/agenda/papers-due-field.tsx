'use client';

import { useId } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { Field, INPUT } from '../meeting-form-parts.tsx';

/** The meeting's papers deadline as the agenda answer gives it, and the latest it may be. */
export type PapersDueLimits = { on: string | null; latestOn: string };

/**
 * The day the papers are due, in the agenda editor: a date no later than
 * the meeting's day, empty for none, and No deadline to clear it. Each
 * presenter whose item has no document yet is reminded the day before.
 */
export function PapersDueField({
  value,
  latestOn,
  onChange,
}: {
  value: string;
  latestOn: string;
  onChange: (day: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div>
      <Field id={id} label={t('meetingAgenda.papersDueLabel')} optional>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={id}
            type="date"
            value={value}
            max={latestOn}
            aria-describedby={hintId}
            onChange={(event) => onChange(event.target.value)}
            className={INPUT.replace('w-full', 'w-auto')}
          />
          {value ? (
            <button
              type="button"
              onClick={() => onChange('')}
              className="inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('meetingAgenda.papersDueClear')}
            </button>
          ) : null}
        </div>
      </Field>
      <p id={hintId} className="mt-1 text-pretty text-xs text-faint">
        {t('meetingAgenda.papersDueHint')}
      </p>
    </div>
  );
}
