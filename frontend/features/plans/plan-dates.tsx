'use client';

import { XIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { DAYS_OFF_MAX, daysOffOf, usableStart } from '../../lib/work-days.ts';
import { FIELD, planDay } from './plan-words.ts';

/**
 * When the work starts, which dates every task, and the days off it steps
 * over. Cleared, the plan goes on the board undated.
 */
export function PlanDates({
  startOn,
  onStartOn,
  usable,
  daysOff,
  onDaysOff,
}: {
  startOn: string;
  onStartOn: (day: string) => void;
  /** Whether the start day typed in is one the plan can be dated from. */
  usable: boolean;
  daysOff: readonly string[];
  onDaysOff: (days: string[]) => void;
}) {
  return (
    <>
      <div className="space-y-2">
        <label htmlFor="plan-start" className="text-sm font-medium text-content">
          Work starts on
        </label>
        <input
          id="plan-start"
          type="date"
          className={`${FIELD} sm:max-w-[14rem]`}
          value={startOn}
          aria-describedby="plan-start-hint"
          onChange={(event) => onStartOn(event.target.value)}
        />
        <p id="plan-start-hint" className="text-xs text-muted">
          {usable
            ? 'Each task is due on the working day it should end, weekends and days off skipped. Clear the day to add the tasks without due days.'
            : 'No due days: the tasks go on the board undated. Pick a day to date them.'}
        </p>
      </div>
      {usable ? <PlanDaysOff days={daysOff} onChange={onDaysOff} /> : null}
    </>
  );
}

/**
 * Days nobody works on the plan besides weekends, such as public holidays:
 * picked one at a time, shown as chips to take out again. The dates of
 * every task step over them.
 */
function PlanDaysOff({
  days,
  onChange,
}: {
  days: readonly string[];
  onChange: (days: string[]) => void;
}) {
  const [day, setDay] = useState('');
  const full = days.length >= DAYS_OFF_MAX;
  const add = () => {
    if (!usableStart(day) || full) return;
    onChange(daysOffOf([...days, day]));
    setDay('');
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-content">Days off</legend>
      <p id="plan-days-off-hint" className="text-xs text-muted">
        {full
          ? `At most ${DAYS_OFF_MAX} days off on one plan.`
          : 'Holidays and other days nobody works, skipped as weekends are.'}
      </p>
      <div className="flex gap-2">
        <input
          type="date"
          aria-label="A day off"
          aria-describedby="plan-days-off-hint"
          className={`${FIELD} sm:max-w-[14rem]`}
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
                <time dateTime={off}>{planDay(off)}</time>
                <button
                  type="button"
                  aria-label={`Work on ${planDay(off)} after all`}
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
