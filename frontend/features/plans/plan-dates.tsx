'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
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
  const { t, plural } = useT();
  return (
    <>
      <div className="space-y-2">
        <label htmlFor="plan-start" className="text-sm font-medium text-content">
          {t('plan.startLabel')}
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
          {usable ? t('plan.startHint') : t('plan.undatedHint')}
        </p>
      </div>
      {usable ? (
        <DaysOffField
          days={daysOff}
          onChange={onDaysOff}
          max={DAYS_OFF_MAX}
          hint={t('plan.daysOffHint')}
          fullHint={plural('plan.daysOffFull', DAYS_OFF_MAX)}
          dayLabel={planDay}
        />
      ) : null}
    </>
  );
}
