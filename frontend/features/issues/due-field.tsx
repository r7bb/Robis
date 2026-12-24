'use client';

import { DueChip } from '../../components/ui/due-chip.tsx';
import { localToday, quickDueDays } from '../../lib/due-date.ts';
import { VALUE_CHIP, VALUE_FIELD } from './property-look.ts';

/**
 * An issue's due day (C1): a date field, how near the day is, and under it
 * the days picked most (today, tomorrow, Friday, Monday) one tap each.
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
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="group/due relative flex min-w-[7.5rem] flex-1">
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
            // Empty and not in use, the browser's own "mm/dd/yyyy" is hidden
            // under the words below; in use, it shows to type into.
            className={`${VALUE_FIELD} w-full ${dueOn ? '' : 'text-transparent focus:text-faint'}`}
          />
          {!dueOn && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 flex items-center border border-transparent px-2 text-sm text-faint group-focus-within/due:hidden"
            >
              No due day
            </span>
          )}
        </span>
        {dueOn && <DueChip dueOn={dueOn} finished={finished} />}
      </span>
      {canEdit && (
        <span className="flex min-w-0 flex-wrap items-center gap-0.5 px-0.5">
          <QuickDays dueOn={dueOn} onChange={onChange} />
          {dueOn && (
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label="Clear the due day"
              className={VALUE_CHIP}
            >
              Clear
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** The days picked most, as small buttons under the day; the one set now is marked. */
function QuickDays({
  dueOn,
  onChange,
}: {
  dueOn: string | null;
  onChange: (dueOn: string) => void;
}) {
  return (
    <fieldset aria-label="Quick due days" className="flex min-w-0 flex-wrap items-center gap-0.5">
      {quickDueDays(localToday()).map(({ label, day }) => (
        <button
          key={label}
          type="button"
          aria-pressed={dueOn === day}
          title={day}
          onClick={() => onChange(day)}
          // Finger-sized on a touch screen; as small as the words with a mouse.
          className={`${VALUE_CHIP} aria-pressed:bg-accent/15 aria-pressed:text-content`}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
