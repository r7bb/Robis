'use client';

import { XIcon } from '@phosphor-icons/react';
import { useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { daysOffOf, usableStart } from '../../lib/work-days.ts';

const FIELD =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:max-w-[14rem]';

/**
 * Days nobody works besides weekends, such as public holidays: picked one at
 * a time, shown as chips to take out again. Used on a plan and for the
 * whole workspace.
 */
export function DaysOffField({
  days,
  onChange,
  max,
  hint,
  fullHint,
  dayLabel,
  disabled = false,
}: {
  days: readonly string[];
  onChange: (days: string[]) => void;
  /** At most this many days. */
  max: number;
  hint: string;
  /** Said instead of the hint once there are `max` days. */
  fullHint: string;
  /** How a day reads on its chip. */
  dayLabel: (day: string) => string;
  disabled?: boolean;
}) {
  const hintId = useId();
  const [day, setDay] = useState('');
  const full = days.length >= max;
  const add = () => {
    if (!usableStart(day) || full) return;
    onChange(daysOffOf([...days, day], max));
    setDay('');
  };
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium text-content">Days off</legend>
      <p id={hintId} className="text-xs text-muted">
        {full ? fullHint : hint}
      </p>
      <div className="flex gap-2">
        <input
          type="date"
          aria-label="A day off"
          aria-describedby={hintId}
          className={FIELD}
          value={day}
          disabled={full}
          onChange={(event) => setDay(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button onClick={add} disabled={!usableStart(day) || full}>
          Add
        </Button>
      </div>
      {days.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Days off">
          {days.map((off) => (
            <li key={off}>
              <span className="inline-flex items-center gap-1 rounded-full border border-line py-0.5 pl-2 pr-1 text-xs text-content">
                <time dateTime={off}>{dayLabel(off)}</time>
                <button
                  type="button"
                  aria-label={`Work on ${dayLabel(off)} after all`}
                  onClick={() => onChange(days.filter((other) => other !== off))}
                  className="rounded-full p-0.5 text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  <XIcon size={12} aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}
