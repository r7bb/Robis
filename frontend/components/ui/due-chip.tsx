'use client';

import { type DueTone, describeDue, localToday } from '../../lib/due-date.ts';

/** How each due tone looks: louder as the day nears, red once it has passed. */
export const DUE_TONES: Record<DueTone, string> = {
  overdue: 'bg-rose-400/10 px-1.5 text-rose-300',
  soon: 'text-amber-300',
  later: 'text-muted',
  done: 'text-faint',
};

/** When an issue is due (C1), louder as the day nears and once it has passed. */
export function DueChip({ dueOn, finished }: { dueOn: string; finished: boolean }) {
  const { text, tone } = describeDue(dueOn, localToday(), finished);
  return (
    <time
      dateTime={dueOn}
      className={`inline-flex rounded py-0.5 text-[0.625rem] font-medium tabular-nums ${DUE_TONES[tone]}`}
    >
      {text}
    </time>
  );
}
