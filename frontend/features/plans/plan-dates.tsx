'use client';

import { DAYS_OFF_MAX } from '../../lib/work-days.ts';
import { DaysOffField } from '../work-days/days-off-field.tsx';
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
      {usable ? (
        <DaysOffField
          days={daysOff}
          onChange={onDaysOff}
          max={DAYS_OFF_MAX}
          hint="Holidays and other days nobody works, skipped as weekends are. The workspace’s own are here to start with."
          fullHint={`At most ${DAYS_OFF_MAX} days off on one plan.`}
          dayLabel={planDay}
        />
      ) : null}
    </>
  );
}
