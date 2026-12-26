'use client';

import { durationText } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import type { HourWindow } from '../calendar/hour-window.ts';
import { clockOf, LENGTH_CHOICES, startChoices } from './plan-model.ts';

/**
 * The keyboard's way to plan, and a phone's: a day of the week, a start
 * time on a quarter hour and a length, in a small dialog. Used to plan an
 * issue from the list and to move a block already planned.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

export type Pick = { dayIndex: number; minute: number; minutes: number };

export function PlanPicker({
  heading,
  days,
  window,
  initial,
  submitLabel,
  onSubmit,
  onClose,
}: {
  heading: string;
  /** The week's days, as the picker names them. */
  days: readonly string[];
  window: HourWindow;
  initial: Pick;
  submitLabel: string;
  onSubmit: (pick: Pick) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const titleId = useId();
  const { leave, dialogProps } = useModalDialog(onClose);
  const [pick, setPick] = useState<Pick>(initial);
  // What the block already has is offered, even outside the hours shown.
  const withOwn = (list: readonly number[], own: number) =>
    [...new Set([...list, own])].sort((a, b) => a - b);
  const starts = withOwn(startChoices(window), initial.minute);
  const lengths = withOwn(LENGTH_CHOICES, initial.minutes);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(pick);
    leave();
  };
  const set = (field: keyof Pick) => (event: { target: { value: string } }) =>
    setPick({ ...pick, [field]: Number(event.target.value) });

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[12vh] w-[min(24rem,calc(100%-2rem))] rounded-2xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={submit} className="space-y-3 px-5 py-4">
        <h2 id={titleId} className="truncate text-sm font-semibold">
          {heading}
        </h2>
        <label className="block text-xs text-muted">
          {t('myPlan.pickDay')}
          <select value={pick.dayIndex} onChange={set('dayIndex')} className={`${FIELD} mt-1`}>
            {days.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-muted">
            {t('myPlan.pickStart')}
            <select value={pick.minute} onChange={set('minute')} className={`${FIELD} mt-1`}>
              {starts.map((minute) => (
                <option key={minute} value={minute}>
                  {clockOf(minute)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-muted">
            {t('myPlan.pickLength')}
            <select value={pick.minutes} onChange={set('minutes')} className={`${FIELD} mt-1`}>
              {lengths.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {durationText(minutes)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={leave}>
            {t('myPlan.cancel')}
          </Button>
          <Button type="submit" variant="primary">
            {submitLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
