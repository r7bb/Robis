'use client';

import { XIcon } from '@phosphor-icons/react';
import { useId, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { WordedDate } from '../../components/ui/worded-date.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { daysOffOf, usableStart } from '../../lib/work-days.ts';

const FIELD =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Days nobody works besides weekends, such as public holidays: picked one at
 * a time, shown as chips to take out again. Used on a plan and for the
 * whole workspace.
 */
export function DaysOffField({
  days,
  onChange,
  max,
  hint,
  fullHint,
  dayLabel,
  quietLegend = false,
  legend: named,
}: {
  days: readonly string[];
  /** Saves the days; a rejection keeps the day typed in, to try again. */
  onChange: (days: string[]) => unknown;
  /** At most this many days. */
  max: number;
  hint: string;
  /** Said instead of the hint once there are `max` days. */
  fullHint: string;
  /** How a day reads on its chip. */
  dayLabel: (day: string) => string;
  /** For screen readers only, where a heading above already names the days. */
  quietLegend?: boolean;
  /** What the days are, named for the field and its list; "Days off" unless given. */
  legend?: string;
}) {
  const { t } = useT();
  const legend = named ?? t('daysOff.legend');
  const hintId = useId();
  const [day, setDay] = useState('');
  // One change at a time, without disabling anything: focus stays put.
  const saving = useRef(false);
  // Where focus goes once a chip, or the day typed in, is gone.
  const input = useRef<HTMLInputElement>(null);
  const full = days.length >= max;
  const save = async (next: string[], typed: boolean) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await onChange(next);
      if (typed) setDay('');
      input.current?.focus();
    } catch {
      // Not saved: the caller says why, and the day typed in stays.
    } finally {
      saving.current = false;
    }
  };
  const add = () => {
    if (!usableStart(day) || full) return;
    void save(daysOffOf([...days, day], max), true);
  };
  return (
    <fieldset className="space-y-2">
      <legend className={quietLegend ? 'sr-only' : 'text-sm font-medium text-content'}>
        {legend}
      </legend>
      <p id={hintId} className="text-xs text-muted">
        {full ? fullHint : hint}
      </p>
      <div className="flex gap-2">
        <WordedDate
          ref={input}
          box="w-full sm:max-w-[14rem]"
          inset="px-3"
          words={t('daysOff.pickDay')}
          aria-label={t('daysOff.dayToAdd')}
          aria-describedby={hintId}
          className={FIELD}
          value={day}
          disabled={full}
          onChange={(event) => setDay(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button onClick={add} disabled={!usableStart(day) || full}>
          {t('daysOff.add')}
        </Button>
      </div>
      {days.length ? (
        <ul className="flex flex-wrap gap-2" aria-label={legend}>
          {days.map((off) => (
            <li key={off}>
              <span className="inline-flex items-center gap-1 rounded-full border border-line py-0.5 pl-2 pr-1 text-xs text-content">
                <time dateTime={off}>{dayLabel(off)}</time>
                <button
                  type="button"
                  aria-label={t('daysOff.takeOut', { day: dayLabel(off) })}
                  onClick={() =>
                    void save(
                      days.filter((other) => other !== off),
                      false,
                    )
                  }
                  className="rounded-full p-0.5 text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  <XIcon size={12} aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}
