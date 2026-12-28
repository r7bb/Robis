'use client';

import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import { formatHour } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { HourWindow } from '../calendar/hour-window.ts';
import { type Day, dateKey, weekdayLabel } from '../calendar/week-model.ts';

/**
 * The plan's controls: the week it shows and the way to the next and the
 * last, the hours it shows, and, on a phone, which day.
 */

const STEP =
  'grid h-8 place-items-center rounded-md px-2.5 text-xs font-medium text-muted transition hover:bg-content/5 hover:text-content motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const SELECT =
  'rounded-md border border-line bg-raised px-1.5 py-1 text-xs text-content focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

const HOURS = Array.from({ length: 25 }, (_, hour) => hour);

export function WeekSteps({
  title,
  onThisWeek,
  onStep,
}: {
  title: string;
  onThisWeek: boolean;
  onStep: (step: -1 | 0 | 1) => void;
}) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="mr-auto text-lg font-semibold tracking-tight text-content">{title}</h2>
      <div className="inline-flex items-center gap-0.5 rounded-lg border border-line/70 bg-raised p-0.5 shadow-card">
        <button
          type="button"
          className={STEP}
          aria-label={t('myPlan.previousWeek')}
          onClick={() => onStep(-1)}
        >
          <CaretLeftIcon aria-hidden="true" size={14} weight="bold" />
        </button>
        <button
          type="button"
          className={`${STEP} ${onThisWeek ? 'text-content' : ''}`}
          aria-pressed={onThisWeek}
          onClick={() => onStep(0)}
        >
          {t('myPlan.thisWeek')}
        </button>
        <button
          type="button"
          className={STEP}
          aria-label={t('myPlan.nextWeek')}
          onClick={() => onStep(1)}
        >
          <CaretRightIcon aria-hidden="true" size={14} weight="bold" />
        </button>
      </div>
    </div>
  );
}

/** The hours shown, from and to, kept on this device. */
export function HoursPicker({
  hours,
  onChange,
}: {
  hours: HourWindow;
  onChange: (next: HourWindow) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="flex items-center gap-1.5 text-xs text-muted">
      <legend className="sr-only">{t('myPlan.hours')}</legend>
      <span aria-hidden="true">{t('myPlan.hours')}</span>
      <select
        aria-label={t('myPlan.hoursFrom')}
        value={hours.start}
        onChange={(event) => onChange({ ...hours, start: Number(event.target.value) })}
        className={SELECT}
      >
        {HOURS.filter((hour) => hour < hours.end).map((hour) => (
          <option key={hour} value={hour} suppressHydrationWarning>
            {formatHour(hour)}
          </option>
        ))}
      </select>
      <span aria-hidden="true">{t('myPlan.to')}</span>
      <select
        aria-label={t('myPlan.hoursTo')}
        value={hours.end}
        onChange={(event) => onChange({ ...hours, end: Number(event.target.value) })}
        className={SELECT}
      >
        {HOURS.filter((hour) => hour > hours.start).map((hour) => (
          <option key={hour} value={hour} suppressHydrationWarning>
            {hour === 24 ? t('myPlan.midnight') : formatHour(hour)}
          </option>
        ))}
      </select>
    </fieldset>
  );
}

/** On a phone: one day at a time, picked here. */
export function DaySwitcher({
  days,
  selected,
  todayKey,
  onSelect,
}: {
  days: readonly Day[];
  selected: number;
  todayKey: string;
  onSelect: (index: number) => void;
}) {
  const { t } = useT();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of buttons picking a day, not form controls
    <div role="group" aria-label={t('myPlan.pickDay')} className="grid grid-cols-7 gap-1 sm:hidden">
      {days.map((day, index) => {
        const on = index === selected;
        const today = dateKey(day) === todayKey;
        return (
          <button
            key={dateKey(day)}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(index)}
            className={`flex min-h-11 flex-col items-center justify-center rounded-lg border text-[0.6875rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${on ? 'border-accent bg-accent/15 text-content' : 'border-line bg-raised text-muted'}`}
          >
            <span>{weekdayLabel(day)}</span>
            <span className={`text-sm tabular-nums ${today ? 'font-semibold text-content' : ''}`}>
              {day.day}
            </span>
          </button>
        );
      })}
    </div>
  );
}
