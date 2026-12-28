'use client';

import { DueChip } from '../../components/ui/due-chip.tsx';
import { WordedDate } from '../../components/ui/worded-date.tsx';
import { localToday, quickDueDays } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { VALUE_CHIP, VALUE_FIELD } from './property-look.ts';

/**
 * An issue's due day (C1): a date field, how near the day is, and under it
 * the days picked most (today, tomorrow, Friday, Monday) one tap each.
 */
export function DueField({
  dueOn,
  finished,
  canEdit,
  onChange,
}: {
  dueOn: string | null;
  finished: boolean;
  canEdit: boolean;
  onChange: (dueOn: string | null) => void;
}) {
  const { t } = useT();
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        <WordedDate
          box="min-w-[7.5rem] flex-1"
          value={dueOn ?? ''}
          words={t('issue.noDueDay')}
          disabled={!canEdit}
          onChange={(event) => {
            // A day half typed reads as empty; only a whole day, or the
            // field emptied on purpose, is sent.
            if (!event.target.value && event.target.validity.badInput) return;
            onChange(event.target.value || null);
          }}
          aria-label={t('issue.dueDay')}
          className={VALUE_FIELD}
        />
        {dueOn && <DueChip dueOn={dueOn} finished={finished} />}
      </span>
      {canEdit && (
        <span className="flex min-w-0 flex-wrap items-center gap-0.5 px-0.5">
          <QuickDays dueOn={dueOn} onChange={onChange} />
          {dueOn && (
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label={t('issue.clearDue')}
              className={VALUE_CHIP}
            >
              {t('issue.clear')}
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** The days picked most, as small buttons under the day; the one set now is marked. */
function QuickDays({
  dueOn,
  onChange,
}: {
  dueOn: string | null;
  onChange: (dueOn: string) => void;
}) {
  const { t, locale } = useT();
  return (
    <fieldset
      aria-label={t('issue.quickDays')}
      className="flex min-w-0 flex-wrap items-center gap-0.5"
    >
      {quickDueDays(localToday(), locale).map(({ label, day }) => (
        <button
          key={label}
          type="button"
          aria-pressed={dueOn === day}
          title={day}
          onClick={() => onChange(day)}
          // Finger-sized on a touch screen; 24px with a mouse (WCAG 2.2 target size).
          className={`${VALUE_CHIP} aria-pressed:bg-accent/15 aria-pressed:text-content`}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
