'use client';

import type { BlockSpan } from '@robis/shared';
import type { HourWindow } from '../calendar/hour-window.ts';
import { type Day, dateKey, dayLabel } from '../calendar/week-model.ts';
import { HourRail } from '../calendar/week-parts.tsx';
import type { BlockActions } from './plan-block.tsx';
import { PlanColumn, type PlanDrag } from './plan-column.tsx';
import { type DayMark, windowSpan } from './plan-model.ts';
import { type PlanBlock, spanOfBlock } from './use-plan.ts';

/**
 * The week as a grid: each day's name along the top, the hours down the
 * side, and a column a day. On a phone only the day picked shows.
 */

const HOUR_PX = 44;
const COLUMNS = 'grid-cols-[3rem_minmax(0,1fr)] sm:grid-cols-[3rem_repeat(7,minmax(0,1fr))]';

function headingTone(today: boolean, mark: DayMark): string {
  if (today) return 'font-semibold text-content';
  return mark ? 'text-faint' : 'text-muted';
}

export function PlanGrid({
  days,
  zone,
  hours,
  marks,
  blocks,
  todayIndex,
  selected,
  minute,
  drag,
  onDrop,
  actions,
}: {
  days: readonly Day[];
  zone: string;
  hours: HourWindow;
  /** Why each day is greyed, if it is. */
  marks: readonly DayMark[];
  blocks: readonly PlanBlock[];
  /** Today's place in the week, or -1. */
  todayIndex: number;
  /** The day a phone shows. */
  selected: number;
  /** The time now, once the page knows it. */
  minute: Date | null;
  drag: PlanDrag | null;
  onDrop: (drag: PlanDrag, span: BlockSpan) => void;
  actions: BlockActions;
}) {
  const wins = days.map((day) => windowSpan(day, hours, zone));
  const todayWin = todayIndex >= 0 ? wins[todayIndex] : undefined;
  const nowAt =
    todayWin && minute
      ? (minute.getTime() - todayWin.start) / (todayWin.end - todayWin.start)
      : null;

  return (
    <div className="overflow-hidden rounded-xl border border-line/70 bg-surface shadow-card">
      <div className={`grid border-b border-line/70 bg-raised ${COLUMNS}`}>
        <div />
        {days.map((day, index) => (
          <div
            key={dateKey(day)}
            className={`border-l border-line/60 px-1.5 py-2 text-center text-xs ${index === selected ? '' : 'hidden sm:block'} ${headingTone(index === todayIndex, marks[index] ?? null)}`}
          >
            {dayLabel(day)}
          </div>
        ))}
      </div>
      <div className={`grid ${COLUMNS}`} style={{ height: (hours.end - hours.start) * HOUR_PX }}>
        <HourRail
          hours={hours}
          hourPx={HOUR_PX}
          now={minute ?? new Date()}
          nowAt={nowAt !== null && nowAt >= 0 && nowAt <= 1 ? nowAt : null}
        />
        {days.map((day, index) => {
          const win = wins[index]!;
          return (
            <PlanColumn
              key={dateKey(day)}
              win={win}
              hours={hours}
              mark={marks[index] ?? null}
              blocks={blocks.filter((block) => {
                const span = spanOfBlock(block);
                return span.start < win.end && span.end > win.start;
              })}
              drag={drag}
              now={index === todayIndex ? minute : null}
              hidden={index !== selected}
              onDrop={onDrop}
              actions={actions}
            />
          );
        })}
      </div>
    </div>
  );
}
