'use client';

import { CalendarStarIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { daysAwayWords, localDay } from './org-date-model.ts';
import { type MyOrgDate, useMyOrgDates } from './use-org-dates.ts';

/**
 * The organization calendar on Your day (O7): the yearly dates on your day
 * today, across your workspaces, from their heads up to the day itself.
 * Those of a seat show only to whoever holds it on the date. Nothing at all
 * when there are none, so a day without dates looks as it always did.
 */
export function DayDates({ now }: { now: Date | null }) {
  const { t } = useT();
  const mine = useMyOrgDates(now ? localDay(now) : null);
  const dates = mine.data?.dates ?? [];
  if (dates.length === 0) return null;
  return (
    <section aria-label={t('orgDates.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {dates.map((date) => (
          <DayDate key={`${date.id}-${date.on}`} date={date} />
        ))}
      </ul>
    </section>
  );
}

function DayDate({ date }: { date: MyOrgDate }) {
  const { t, locale } = useT();
  const today = date.daysAway === 0;
  const whose = date.seatName
    ? t('orgDates.day.as', { seat: date.seatName, workspace: date.workspaceName })
    : t('orgDates.day.forEveryone', { workspace: date.workspaceName });
  return (
    <li>
      <Link
        href={`/workspaces/${date.workspaceId}/seats/dates`}
        data-day-date={date.id}
        className={`flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
          today ? 'bg-accent/10 hover:bg-accent/15' : 'bg-content/[0.03] hover:bg-content/[0.07]'
        }`}
      >
        <CalendarStarIcon
          aria-hidden="true"
          size={16}
          weight={today ? 'fill' : 'regular'}
          className={`mt-0.5 shrink-0 ${today ? 'text-accent-soft' : 'text-muted'}`}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-sm text-content">{date.name}</span>
            <time
              dateTime={date.on}
              className={`ml-auto shrink-0 text-xs ${today ? 'font-medium text-content' : 'text-muted'}`}
            >
              {daysAwayWords(date.daysAway, locale)}
            </time>
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted">{whose}</span>
          {date.notes ? (
            <span className="mt-0.5 block truncate text-xs text-faint">{date.notes}</span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}
