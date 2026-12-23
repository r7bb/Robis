'use client';

import { type FormEvent, type Ref, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import {
  type Busy,
  freeTimeText,
  type Slot,
  slotOfTimes,
  slotText,
  zoneName,
} from './free-time.ts';
import type { FreeNote, FreeTime } from './use-free-time.ts';
import { type Day, dateKey, dayLabel, weekdayLabel } from './week-model.ts';

/**
 * The bar Share free time brings up over the week: what is picked, Copy
 * times and Clear, and a day with two times for picking without a mouse
 * (or on a phone, where the week is a list and nothing is dragged).
 */

const FIELD =
  'mt-1 block rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const QUIET =
  'h-8 rounded-md px-2.5 text-xs font-medium text-muted transition hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 disabled:hover:bg-transparent motion-safe:active:scale-[0.98]';

/** The page's words for days and spans, so what is copied reads as the page does. */
function useWords() {
  const { t } = useT();
  return {
    day: (day: Day, withDate: boolean) => (withDate ? dayLabel(day) : weekdayLabel(day)),
    span: (start: string, end: string) => t('calendar.span', { start, end }),
  };
}

function NoteLine({ note, zone }: { note: FreeNote | null; zone: string }) {
  const { t } = useT();
  const words = useWords();
  const time = note?.kept.map((slot) => slotText(slot, zone, true, words)).join(', ') ?? '';
  const said: Record<FreeNote['outcome'], string> = {
    added: t('calendar.freeAdded', { time }),
    trimmed: t('calendar.freeTrimmed', { time }),
    taken: t('calendar.freeTaken'),
    past: t('calendar.freePast'),
    badRange: t('calendar.freeBadRange'),
  };
  return (
    <p aria-live="polite" className="min-h-4 text-xs text-muted">
      {note ? said[note.outcome] : ''}
    </p>
  );
}

function Picks({
  slots,
  zone,
  onRemove,
}: {
  slots: readonly Slot[];
  zone: string;
  onRemove: (index: number) => void;
}) {
  const { t } = useT();
  const words = useWords();
  const list = useRef<HTMLUListElement>(null);
  // The removed pick's button goes with it: focus moves to the pick now in
  // its place, or to the day picker once none are left.
  const removeAt = (index: number) => {
    onRemove(index);
    requestAnimationFrame(() => {
      const buttons = list.current?.querySelectorAll<HTMLButtonElement>('button');
      const next = buttons?.[Math.min(index, buttons.length - 1)];
      (next ?? document.querySelector<HTMLElement>('[data-free-time-bar] select'))?.focus();
    });
  };
  if (slots.length === 0) return <p className="text-xs text-faint">{t('calendar.freeNone')}</p>;
  return (
    <ul ref={list} aria-label={t('calendar.freePicked')} className="flex flex-wrap gap-1.5">
      {slots.map((slot, index) => {
        const said = slotText(slot, zone, true, words);
        return (
          <li
            key={`${slot.start}-${slot.end}`}
            className="inline-flex items-center gap-1 rounded-md border-2 border-accent-soft bg-tint-lime/30 py-0.5 pl-2 pr-0.5 text-xs tabular-nums text-content"
          >
            {said}
            <button
              type="button"
              onClick={() => removeAt(index)}
              aria-label={t('calendar.freeRemove', { time: said })}
              title={t('calendar.freeRemove', { time: said })}
              className="grid h-6 w-6 place-items-center rounded text-muted transition hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3 w-3" fill="none">
                <path
                  d="m4 4 8 8M12 4l-8 8"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A day of the week shown and two times, added as a pick with Enter or the button. */
function PickByTimes({
  days,
  firstDay,
  onAdd,
}: {
  days: readonly Day[];
  /** The day picked at first: today when it is in the week. */
  firstDay: Day;
  onAdd: (day: Day, from: string, to: string) => void;
}) {
  const { t } = useT();
  const [dayKey, setDayKey] = useState(() => dateKey(firstDay));
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('10:00');
  const day = days.find((d) => dateKey(d) === dayKey) ?? days[0]!;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onAdd(day, from, to);
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <label className="block text-xs text-faint">
        {t('calendar.freeDay')}
        <select value={dateKey(day)} onChange={(e) => setDayKey(e.target.value)} className={FIELD}>
          {days.map((d) => (
            <option key={dateKey(d)} value={dateKey(d)}>
              {dayLabel(d)}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs text-faint">
        {t('calendar.freeFrom')}
        <input
          type="time"
          step={900}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className={FIELD}
        />
      </label>
      <label className="block text-xs text-faint">
        {t('calendar.freeTo')}
        <input
          type="time"
          step={900}
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className={FIELD}
        />
      </label>
      <button
        type="submit"
        className="h-9 rounded-md border border-line bg-surface px-3 text-xs font-medium text-content transition hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98]"
      >
        {t('calendar.freeAdd')}
      </button>
    </form>
  );
}

/** The week's Share free time button: pressed while the mode is on. */
export function ShareFreeButton({
  ref,
  freeTime,
}: {
  ref: Ref<HTMLButtonElement>;
  freeTime: FreeTime;
}) {
  const { t } = useT();
  return (
    <button
      ref={ref}
      type="button"
      onClick={freeTime.toggle}
      aria-pressed={freeTime.on}
      title={t('calendar.shareFreeTip')}
      className={`h-9 rounded-lg border px-3 text-xs font-semibold shadow-card transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98] ${freeTime.on ? 'border-accent-soft bg-tint-lime/30 text-content' : 'border-line/70 bg-raised text-muted hover:text-content'}`}
    >
      {t('calendar.shareFree')}
    </button>
  );
}

/** The bar itself, shown only while Share free time is on. */
export function FreeTimeBar(props: Parameters<typeof OpenBar>[0]) {
  return props.freeTime.on ? <OpenBar {...props} /> : null;
}

function OpenBar({
  freeTime,
  days,
  today,
  zone,
  busy,
}: {
  freeTime: FreeTime;
  /** The week shown, for the day picker. */
  days: readonly Day[];
  today: Day;
  zone: string;
  /** Your meetings this week, which picks are kept clear of. */
  busy: readonly Busy[];
}) {
  const { t } = useT();
  const words = useWords();
  const { said, copy } = useCopy();
  const nothing = freeTime.slots.length === 0;
  const copyLabel =
    said === 'copied'
      ? t('calendar.freeCopied')
      : said === 'failed'
        ? t('calendar.freeCopyFailed')
        : t('calendar.freeCopy');
  const firstDay = days.find((d) => dateKey(d) === dateKey(today)) ?? days[0]!;
  return (
    <section
      aria-label={t('calendar.shareFree')}
      data-free-time-bar
      className="mb-4 space-y-3 rounded-xl border border-accent-soft/60 bg-raised p-3 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-muted">
          {t('calendar.freeHow', { zone: zoneName(zone) })}
        </p>
        <button
          type="button"
          disabled={nothing}
          onClick={() => void copy(freeTimeText(freeTime.slots, zone, words))}
          className="h-8 rounded-md bg-accent px-3 text-xs font-semibold text-accent-contrast shadow-card transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 disabled:hover:brightness-100 motion-safe:active:scale-[0.98]"
        >
          <span aria-live="polite">{copyLabel}</span>
        </button>
        <button type="button" disabled={nothing} onClick={freeTime.clear} className={QUIET}>
          {t('calendar.freeClear')}
        </button>
        <button
          type="button"
          onClick={freeTime.leave}
          aria-keyshortcuts="Escape"
          title={t('calendar.freeDoneTip')}
          className={QUIET}
        >
          {t('calendar.freeDone')}
        </button>
      </div>
      <Picks slots={freeTime.slots} zone={zone} onRemove={freeTime.remove} />
      <PickByTimes
        key={dateKey(days[0]!)}
        days={days}
        firstDay={firstDay}
        onAdd={(day, from, to) => freeTime.add(slotOfTimes(day, from, to, zone), busy)}
      />
      <NoteLine note={freeTime.note} zone={zone} />
    </section>
  );
}
