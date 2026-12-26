import { cycleHoursLine, cyclePointsLine } from '../../lib/estimate.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translatePlural } from '../../lib/i18n/translate.ts';
import { addedLine, daysLeftLine } from '../cycles/cycle-days.ts';

type RunningCycle = {
  total: number;
  done: number;
  canceled: number;
  added: number;
  carried: number;
  endsOn: string;
  estimatedMinutes?: number;
  estimatedDoneMinutes?: number;
  estimatedPoints?: number;
  estimatedDonePoints?: number;
};

/** How much of what is planned is done, 0 to 1; a cycle of canceled work only is none done. */
export function doneShare(cycle: RunningCycle): number {
  const planned = cycle.total - cycle.canceled;
  return planned > 0 ? Math.min(1, cycle.done / planned) : 0;
}

/** "3 of 8 done · 4 days left · 1 added mid-cycle · 2 carried over", in the reader's language. */
export function cycleLine(cycle: RunningCycle, today: string, locale: Locale = 'en'): string {
  const planned = cycle.total - cycle.canceled;
  const done = translatePlural(locale, 'cycle.doneOf', planned, {
    done: cycle.done,
    total: planned,
  });
  const carried =
    cycle.carried > 0 ? translatePlural(locale, 'insights.cycles.carried', cycle.carried) : '';
  // Hours where its issues carry time; points where they carry points alone.
  const estimated = cycleHoursLine(cycle, locale) || cyclePointsLine(cycle, locale);
  return `${done}${estimated} · ${daysLeftLine(today, cycle.endsOn, locale)}${addedLine(cycle.added, locale)}${carried}`;
}
