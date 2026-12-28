'use client';

import { CaretDownIcon, CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type Month, monthWeeks, stepFocus, stepMonth } from './month-model.ts';
import { type Day, dateKey, sameDay, weekdayLabel } from './week-model.ts';

const utc = (day: Day) => new Date(Date.UTC(day.year, day.month - 1, day.day));
const monthName = (month: Month) =>
  dateFormat({ month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(month.year, month.month - 1, 1)),
  );
const fullDate = (day: Day) => dateFormat({ dateStyle: 'full', timeZone: 'UTC' }).format(utc(day));

/**
 * The week's title as a button that opens a small month, to go straight to
 * any week: the week on show is marked, today is in the accent, and the
 * keys are a date picker's (arrows, Home, End, Page Up, Page Down).
 */
export function WeekPicker({
  title,
  days,
  today,
  onPick,
}: {
  title: string;
  days: readonly Day[];
  today: Day;
  onPick: (day: Day) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (card.current?.contains(target) || trigger.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((now) => !now)}
        className="-ml-1.5 inline-flex items-center gap-1.5 rounded-lg px-1.5 text-left transition hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        title={t('calendar.pickWeek')}
      >
        {title}
        <CaretDownIcon
          aria-hidden="true"
          size={16}
          weight="bold"
          className={`text-faint transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div ref={card}>
          <SmallMonth
            days={days}
            today={today}
            onPick={(day) => {
              onPick(day);
              close();
            }}
            onClose={close}
          />
        </div>
      ) : null}
    </div>
  );
}

function SmallMonth({
  days,
  today,
  onPick,
  onClose,
}: {
  days: readonly Day[];
  today: Day;
  onPick: (day: Day) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const start = days.some((day) => sameDay(day, today)) ? today : days[0]!;
  const [focus, setFocus] = useState<Day>(start);
  const [month, setMonth] = useState<Month>({ year: start.year, month: start.month });
  const grid = useRef<HTMLTableElement>(null);
  // Set when opening and by the keys; the month arrows leave the focus where it is.
  const follow = useRef(true);
  const shown = new Set(days.map(dateKey));
  const weeks = monthWeeks(month);

  // The focus follows the keys; on opening it lands on today or the week's Monday.
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-month-day="${dateKey(focus)}"]`)?.focus();
  }, [focus]);

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, day: Day) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const next = stepFocus(day, event.key);
    if (!next) return;
    event.preventDefault();
    follow.current = true;
    setFocus(next);
    setMonth({ year: next.year, month: next.month });
  };

  const turn = (by: number) => {
    const to = stepMonth(month, by);
    setMonth(to);
    // Keep a day of the month on show reachable by Tab.
    setFocus((now) =>
      now.month === to.month && now.year === to.year ? now : { ...now, ...to, day: 1 },
    );
  };

  const arrow =
    'grid h-7 w-7 place-items-center rounded-md text-muted transition hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

  return (
    <div
      role="dialog"
      aria-label={t('calendar.pickWeek')}
      className="pop-in absolute left-0 top-full z-40 mt-2 w-[17rem] rounded-xl border border-line bg-raised p-3 text-sm font-normal tracking-normal text-content shadow-dialog"
    >
      <div className="mb-2 flex items-center gap-1">
        <p aria-live="polite" className="mr-auto pl-1 font-semibold">
          {monthName(month)}
        </p>
        <button
          type="button"
          className={arrow}
          aria-label={t('calendar.monthBefore')}
          onClick={() => turn(-1)}
        >
          <CaretLeftIcon aria-hidden="true" size={14} weight="bold" />
        </button>
        <button
          type="button"
          className={arrow}
          aria-label={t('calendar.monthAfter')}
          onClick={() => turn(1)}
        >
          <CaretRightIcon aria-hidden="true" size={14} weight="bold" />
        </button>
      </div>
      <table ref={grid} className="w-full border-separate border-spacing-y-0.5 text-center">
        <thead>
          <tr>
            {weeks[0]!.map((day) => (
              <th
                key={dateKey(day)}
                scope="col"
                className="pb-1 text-[0.6875rem] font-medium text-faint"
              >
                {weekdayLabel(day).slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => {
            const isShown = week.some((day) => shown.has(dateKey(day)));
            return (
              <tr key={dateKey(week[0]!)}>
                {week.map((day, i) => (
                  <DayCell
                    key={dateKey(day)}
                    day={day}
                    edge={i === 0 ? 'start' : i === 6 ? 'end' : null}
                    inShownWeek={isShown}
                    inMonth={day.month === month.month}
                    isToday={sameDay(day, today)}
                    focusable={sameDay(day, focus)}
                    onKey={onKey}
                    onPick={onPick}
                  />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DayCell({
  day,
  edge,
  inShownWeek,
  inMonth,
  isToday,
  focusable,
  onKey,
  onPick,
}: {
  day: Day;
  edge: 'start' | 'end' | null;
  inShownWeek: boolean;
  inMonth: boolean;
  isToday: boolean;
  focusable: boolean;
  onKey: (event: KeyboardEvent<HTMLButtonElement>, day: Day) => void;
  onPick: (day: Day) => void;
}) {
  const ends = edge === 'start' ? 'rounded-l-lg' : edge === 'end' ? 'rounded-r-lg' : '';
  const ink = isToday ? 'font-semibold text-accent-soft' : inMonth ? 'text-content' : 'text-faint';
  return (
    <td className={`p-0 ${inShownWeek ? `bg-accent/10 ${ends}` : ''}`}>
      <button
        type="button"
        data-month-day={dateKey(day)}
        tabIndex={focusable ? 0 : -1}
        aria-label={fullDate(day)}
        aria-current={isToday ? 'date' : undefined}
        onKeyDown={(event) => onKey(event, day)}
        onClick={() => onPick(day)}
        className={`h-8 w-full rounded-lg text-xs tabular-nums transition hover:bg-content/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${ink}`}
      >
        {day.day}
      </button>
    </td>
  );
}
