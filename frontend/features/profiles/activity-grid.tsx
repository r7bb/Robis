'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useEffect, useMemo, useRef } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { activityLevels, yearGrid } from './activity-grid-model.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHADES = [
  'bg-content/[0.07]',
  'bg-accent/30',
  'bg-accent/55',
  'bg-accent/80',
  'bg-accent',
] as const;

/** "Mon 1 Dec", for a cell's tooltip. */
function dayName(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/**
 * Someone's year here at a glance: a square for each day, shaded by how
 * much they did, Monday at the top, this week on the right. The squares
 * ripple in once, column by column; the busiest day sets the darkest
 * shade. Counts follow the same rules as their activity list, on your own
 * calendar.
 */
export function ActivityGrid({ workspaceId, userId }: { workspaceId: string; userId: string }) {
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
  const scroller = useRef<HTMLDivElement>(null);

  // On a narrow screen, open on the recent end.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, []);

  const label =
    grid.total === 0
      ? 'Nothing here in the last year yet.'
      : `${grid.total} ${grid.total === 1 ? 'thing' : 'things'} in the last year${
          grid.longestRun > 1 ? ` · longest run ${grid.longestRun} days` : ''
        }`;

  return (
    <section aria-labelledby="profile-year" className="mt-8 px-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="profile-year" className="text-xs font-semibold uppercase tracking-wide text-faint">
          The last year
        </h2>
        <p className="text-xs text-muted">{year.isPending ? ' ' : label}</p>
      </div>
      <div ref={scroller} className="mt-3 overflow-x-auto pb-1 [scrollbar-width:none]">
        <div
          role="img"
          aria-label={year.isPending ? 'Loading the last year' : label}
          className="activity-grid inline-grid gap-[2px]"
          style={{ gridTemplateColumns: `repeat(${grid.weeks.length}, 9px)` }}
        >
          {grid.weeks.map((week, column) => {
            const first = week[0]!;
            const showMonth = Number(first.day.slice(8, 10)) <= 7;
            return (
              <span
                key={first.day}
                aria-hidden="true"
                className="h-3 text-[9px] leading-3 text-faint"
                style={{ gridColumn: column + 1, gridRow: 1 }}
              >
                {showMonth ? MONTHS[Number(first.day.slice(5, 7)) - 1] : ''}
              </span>
            );
          })}
          {grid.weeks.map((week, column) =>
            week.map((cell, row) => {
              const level = levels[column * 7 + row] ?? 0;
              return (
                <span
                  key={cell.day}
                  aria-hidden="true"
                  title={
                    cell.future
                      ? undefined
                      : `${cell.count === 0 ? 'Nothing' : cell.count} on ${dayName(cell.day)}`
                  }
                  style={
                    {
                      gridColumn: column + 1,
                      gridRow: row + 2,
                      '--column': column,
                    } as CSSProperties
                  }
                  className={`activity-cell h-[9px] w-[9px] rounded-[2px] ${
                    cell.future ? 'bg-transparent' : SHADES[level]
                  }`}
                />
              );
            }),
          )}
        </div>
      </div>
    </section>
  );
}
