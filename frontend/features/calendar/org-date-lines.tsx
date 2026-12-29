'use client';

import type { contracts, ResponseOf } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';

export type WeekOrgDate = ResponseOf<(typeof contracts)['calendar.week']>['orgDates'][number];

/** The week's yearly dates that fall on one day, YYYY-MM-DD; none before the week is read. */
export function orgDatesOn(dates: readonly WeekOrgDate[] | undefined, day: string): WeekOrgDate[] {
  return (dates ?? []).filter((date) => date.on === day);
}

/**
 * The organization calendar's yearly dates on a day of the week (O7), one
 * short line each under the day's heading: the name, and on hover (or to a
 * screen reader) its seat and who holds it that day.
 */
export function OrgDateLines({
  dates,
  roomy = false,
}: {
  dates: readonly WeekOrgDate[];
  /** On a phone's list of days, at the size of the meetings beside it. */
  roomy?: boolean;
}) {
  const { t } = useT();
  if (dates.length === 0) return null;
  return (
    <ul className={roomy ? 'mb-1.5 space-y-1.5' : 'mt-0.5 space-y-0.5'}>
      {dates.map((date) => {
        const whose = date.seatName
          ? t(date.holderName ? 'calendar.orgDateFor' : 'calendar.orgDateVacant', {
              seat: date.seatName,
              holder: date.holderName ?? '',
            })
          : t('orgDates.everyone');
        return (
          <li
            key={date.id}
            data-org-date-on={date.on}
            title={`${date.name} (${whose})`}
            className={`flex min-w-0 items-center text-content ${roomy ? 'gap-2 text-sm' : 'gap-1 text-[0.6875rem]'}`}
          >
            <span
              aria-hidden="true"
              className={`shrink-0 rotate-45 bg-accent-soft ${roomy ? 'size-2' : 'size-1.5'}`}
            />
            <span className="sr-only">{t('calendar.orgDate')}: </span>
            <span className="truncate">{date.name}</span>
            <span className="sr-only">, {whose}</span>
          </li>
        );
      })}
    </ul>
  );
}
