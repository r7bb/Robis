'use client';

import { type CSSProperties, type KeyboardEvent, useRef, useState } from 'react';
import { entrySlug } from '../landing/whats-new-search.ts';
import { longDate, type ShippingDay, type ShippingWeek } from './shipping.ts';

const WEEKDAYS = ['Mon', '', 'Wed', '', 'Fri', '', ''] as const;

const entries = (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`;

/**
 * The shipping grid, a contribution graph of the changelog. Every day that
 * shipped something is a link to its first entry (`#its-title`), which the
 * list opens and brings into view; without script it is still a link.
 *
 * One stop in the tab order, not one per day: arrow keys walk the days that
 * shipped, Home and End go to the first and the last. The line under the
 * grid reads out the day under the pointer or the focus.
 */
export function Heatmap({ weeks }: { weeks: readonly ShippingWeek[] }) {
  const shipped = weeks.flatMap((week) => week.days).filter((day) => day.first !== null);
  const [focusAt, setFocusAt] = useState(shipped.length - 1);
  const [picked, setPicked] = useState<ShippingDay | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const shown = picked ?? shipped[shipped.length - 1];

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = {
      ArrowLeft: focusAt - 1,
      ArrowUp: focusAt - 1,
      ArrowRight: focusAt + 1,
      ArrowDown: focusAt + 1,
      Home: 0,
      End: shipped.length - 1,
    };
    const next = step[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const at = Math.max(0, Math.min(shipped.length - 1, next));
    setFocusAt(at);
    grid.current?.querySelector<HTMLAnchorElement>(`[data-at="${at}"]`)?.focus();
  };

  return (
    <div style={{ '--weeks': weeks.length } as CSSProperties}>
      {/* biome-ignore lint/a11y/useSemanticElements: a group of links, not of form controls, so not a fieldset */}
      <div
        ref={grid}
        role="group"
        aria-label="Days with something shipped. Arrow keys move between them."
        data-wn-grid=""
        onKeyDown={move}
        className="mt-8"
      >
        {weeks.map((week, column) =>
          week.month ? (
            <span
              key={`month-${week.start}`}
              aria-hidden="true"
              style={{ gridColumn: column + 2, gridRow: 1 }}
              className="whitespace-nowrap pb-1 font-mono text-[0.6875rem] text-faint"
            >
              {week.month}
            </span>
          ) : null,
        )}
        {WEEKDAYS.map((name, row) =>
          name ? (
            <span
              key={name}
              aria-hidden="true"
              style={{ gridColumn: 1, gridRow: row + 2 }}
              className="self-center pr-2 font-mono text-[0.6875rem] leading-none text-faint"
            >
              {name}
            </span>
          ) : null,
        )}
        {weeks.flatMap((week, column) =>
          week.days.map((day, row) => {
            const place = {
              gridColumn: column + 2,
              gridRow: row + 2,
              '--week': column,
            } as CSSProperties;
            if (!day.first) {
              return (
                <span
                  key={day.date}
                  aria-hidden="true"
                  data-wn-day=""
                  data-level="0"
                  data-outside={day.outside ? '' : undefined}
                  style={place}
                />
              );
            }
            const at = shipped.indexOf(day);
            return (
              <a
                key={day.date}
                href={`#${entrySlug(day.first)}`}
                data-wn-day=""
                data-level={day.level}
                data-at={at}
                data-picked={shown === day ? '' : undefined}
                tabIndex={at === focusAt ? 0 : -1}
                onFocus={() => {
                  setFocusAt(at);
                  setPicked(day);
                }}
                onPointerEnter={() => setPicked(day)}
                style={place}
              >
                <span className="sr-only">{`${longDate(day.date)}: ${entries(day.count)}`}</span>
              </a>
            );
          }),
        )}
      </div>

      <div className="mt-5 flex max-w-[calc(var(--weeks)*2.4rem+2rem)] flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm">
        {/* For the eye: each day's link already names its date and count. */}
        <p aria-hidden="true" className="min-h-[1.25rem] text-muted">
          {shown ? (
            <>
              <span className="font-mono tabular-nums text-content">{longDate(shown.date)}</span>
              {' · '}
              {entries(shown.count)}
            </>
          ) : null}
        </p>
        <p
          aria-hidden="true"
          className="flex items-center gap-1.5 font-mono text-[0.6875rem] text-faint"
        >
          Fewer
          {[0, 1, 2, 3, 4].map((level) => (
            <span key={level} data-wn-day="" data-level={level} className="size-3" />
          ))}
          More
        </p>
      </div>
    </div>
  );
}
