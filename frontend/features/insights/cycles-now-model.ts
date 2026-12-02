import { cycleHoursLine } from '../../lib/estimate.ts';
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
};

/** How much of what is planned is done, 0 to 1; a cycle of canceled work only is none done. */
export function doneShare(cycle: RunningCycle): number {
  const planned = cycle.total - cycle.canceled;
  return planned > 0 ? Math.min(1, cycle.done / planned) : 0;
}

/** "3 of 8 done · 4 days left · 1 added mid-cycle · 2 carried over". */
export function cycleLine(cycle: RunningCycle, today: string): string {
  const planned = cycle.total - cycle.canceled;
  const carried = cycle.carried > 0 ? ` · ${cycle.carried} carried over` : '';
  return `${cycle.done} of ${planned} done${cycleHoursLine(cycle)} · ${daysLeftLine(today, cycle.endsOn)}${addedLine(cycle.added)}${carried}`;
}
