'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useMemo, useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import {
  activityLevels,
  type Cell,
  dayName,
  type GridSpot,
  stepSpot,
  yearGrid,
} from './activity-grid-model.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHADES = [
  'bg-content/[0.07]',
  'bg-accent/30',
  'bg-accent/55',
  'bg-accent/80',
  'bg-accent',
] as const;

/**
 * Someone's year here at a glance: a square for each day, shaded by how
 * much they did, Monday at the top, this week on the right. It fits the
 * width it is given, the squares growing or shrinking, so no part of the
 * year is ever cut off. Point at or tap a day (or step through with the
 * arrow keys) and it says what was done that day. The squares ripple in
 * once, column by column; the busiest day sets the darkest shade. Counts
 * follow the same rules as their activity list, on your own calendar.
 */
export function ActivityGrid({
  workspaceId,
  userId,
  onOpen,
}: {
  workspaceId: string;
  userId: string;
  /** A day chosen (clicked, tapped, or Enter on it): its activity is shown below. */
  onOpen: (day: string) => void;
}) {
  const tz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const today = localToday();
  const year = useQuery({
    queryKey: ['activity-days', workspaceId, userId, tz],
    queryFn: () =>
      call(contracts['profiles.activityDays'], {
        params: { workspaceId, userId },
        query: { tz },
      }),
  });
  const grid = useMemo(() => yearGrid(year.data?.days ?? [], today), [year.data, today]);
  const levels = useMemo(() => activityLevels(grid.weeks.flat().map((cell) => cell.count)), [grid]);
  const [picked, setPicked] = useState<GridSpot | null>(null);
  const cell = picked ? grid.weeks[picked.column]?.[picked.row] : undefined;

  const label =
    grid.total === 0
      ? 'Nothing here in the last year yet.'
      : `${grid.total} ${grid.total === 1 ? 'thing' : 'things'} in the last year${
          grid.longestRun > 1 ? ` · longest run ${grid.longestRun} days` : ''
        }${grid.currentRun > 1 ? ` · ${grid.currentRun} days running now` : ''}`;

  return (
    <section aria-labelledby="profile-year" className="mt-8 px-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="profile-year" className="text-xs font-semibold uppercase tracking-wide text-faint">
          The last year
        </h2>
        <p className="text-xs text-muted">{year.isPending ? ' ' : label}</p>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a picture of days, not a set of form fields */}
      <div
        role="group"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: one stop in the Tab order, then the arrow keys read the days one at a time, each said aloud below
        tabIndex={0}
        aria-label={`${year.isPending ? 'Loading the last year' : label}. Arrow keys move through the days, Enter shows one.`}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && cell && !cell.future) {
            event.preventDefault();
            onOpen(cell.day);
            return;
          }
          const next = stepSpot(grid.weeks, picked ?? endOf(grid.weeks), event.key);
          if (!next) return;
          event.preventDefault();
          setPicked(next);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setPicked(null);
        }}
        className="activity-grid mt-3 grid w-full max-w-[44rem] gap-[2px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:gap-[3px]"
        style={{ gridTemplateColumns: `repeat(${grid.weeks.length}, minmax(0, 1fr))` }}
      >
        {grid.weeks.map((week, column) => {
          const first = week[0]!;
          const showMonth = Number(first.day.slice(8, 10)) <= 7;
          return (
            <span
              key={first.day}
              aria-hidden="true"
              className="h-3 overflow-visible whitespace-nowrap text-[9px] leading-3 text-faint"
              style={{ gridColumn: column + 1, gridRow: 1 }}
            >
              {showMonth ? MONTHS[Number(first.day.slice(5, 7)) - 1] : ''}
            </span>
          );
        })}
        {grid.weeks.map((week, column) =>
          week.map((day, row) => {
            const level = levels[column * 7 + row] ?? 0;
            const here = picked?.column === column && picked?.row === row;
            return (
              <span
                key={day.day}
                aria-hidden="true"
                onPointerEnter={day.future ? undefined : () => setPicked({ column, row })}
                onClick={
                  day.future
                    ? undefined
                    : () => {
                        setPicked({ column, row });
                        onOpen(day.day);
                      }
                }
                style={
                  {
                    gridColumn: column + 1,
                    gridRow: row + 2,
                    '--column': column,
                  } as CSSProperties
                }
                className={`activity-cell aspect-square w-full rounded-[2px] ${
                  day.future ? 'bg-transparent' : SHADES[level]
                } ${here ? 'ring-1 ring-content ring-offset-1 ring-offset-surface' : ''}`}
              />
            );
          }),
        )}
      </div>
      <div className="mt-2 flex max-w-[44rem] flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <p aria-live="polite" className="min-h-4 text-muted">
          {cell && !cell.future ? (
            <>
              <span className="font-medium text-content">{countWords(cell.count)}</span> on{' '}
              {dayName(cell.day)}
              {cell.count > 0 ? (
                <button
                  type="button"
                  onClick={() => onOpen(cell.day)}
                  className="ml-2 rounded text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  Show them
                </button>
              ) : null}
            </>
          ) : (
            <span className="text-faint">Point at a day to see it.</span>
          )}
        </p>
        <Legend />
      </div>
    </section>
  );
}

/** "Nothing", "1 thing", "3 things": a day's count in words. */
function countWords(count: number): string {
  if (count === 0) return 'Nothing';
  return `${count} ${count === 1 ? 'thing' : 'things'}`;
}

/** Where the keys start from: today. */
function endOf(weeks: readonly Cell[][]): GridSpot {
  return stepSpot(weeks, { column: 0, row: 0 }, 'End') ?? { column: 0, row: 0 };
}

/** What the shades mean, lightest to darkest. */
function Legend() {
  return (
    <p aria-hidden="true" className="flex items-center gap-1 text-[10px] text-faint">
      Less
      {SHADES.map((shade) => (
        <span key={shade} className={`h-2.5 w-2.5 rounded-[2px] ${shade}`} />
      ))}
      More
    </p>
  );
}
