'use client';

import { DueChip } from '../../components/ui/due-chip.tsx';
import { localToday, quickDueDays } from '../../lib/due-date.ts';

/**
 * An issue's due day (C1): a date field, how near the day is, and the days
 * picked most (today, tomorrow, Friday, Monday) one tap each.
 */
export function DueField({
  dueOn,
  finished,
  canEdit,
  onChange,
}: {
  dueOn: string | null;
  finished: boolean;
  canEdit: boolean;
  onChange: (dueOn: string | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-2">
        <input
          type="date"
          value={dueOn ?? ''}
          disabled={!canEdit}
          onChange={(event) => {
            // A day half typed reads as empty; only a whole day, or the
            // field emptied on purpose, is sent.
            if (!event.target.value && event.target.validity.badInput) return;
            onChange(event.target.value || null);
          }}
          aria-label="Due day"
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60"
        />
        {dueOn && <DueChip dueOn={dueOn} finished={finished} />}
        {dueOn && canEdit && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Clear the due day"
            className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
          >
            Clear
          </button>
        )}
      </span>
      {canEdit && <QuickDays dueOn={dueOn} onChange={onChange} />}
    </div>
  );
}

/** The days picked most, as small buttons; the one set now is marked. */
function QuickDays({
  dueOn,
  onChange,
}: {
  dueOn: string | null;
  onChange: (dueOn: string) => void;
}) {
  return (
    <fieldset aria-label="Quick due days" className="flex min-w-0 flex-wrap gap-1">
      {quickDueDays(localToday()).map(({ label, day }) => (
        <button
          key={label}
          type="button"
          aria-pressed={dueOn === day}
          title={day}
          onClick={() => onChange(day)}
          // Finger-sized on a touch screen; as small as the words with a mouse.
          className="rounded-full border border-line px-2 py-0.5 text-xs text-muted transition-colors [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3 hover:border-accent/60 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-pressed:border-accent aria-pressed:bg-accent/15 aria-pressed:text-content"
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
