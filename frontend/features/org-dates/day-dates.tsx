'use client';

import { CalendarStarIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { dayDateLinks, splitAround } from './day-date-links.ts';
import { daysAwayWords, localDay } from './org-date-model.ts';
import { type MyOrgDate, useMyOrgDates } from './use-org-dates.ts';

/**
 * The organization calendar on Your day (O7): the yearly dates on your day
 * today, across your workspaces, from their heads up to the day itself.
 * Those of a seat show only to whoever holds it on the date. Nothing at all
 * when there are none, so a day without dates looks as it always did.
 */
/** Left unfilled in "As {seat}, {workspace}" so the seat can be a link. */
const SEAT_PLACEHOLDER = '{seat}';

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

/**
 * One date: its name links to it on the Yearly dates page, over the whole
 * row, and the seat it is for links to the seat's page. Two links side by
 * side, never one inside the other: the seat's sits above the row's.
 */
function DayDate({ date }: { date: MyOrgDate }) {
  const { locale } = useT();
  const today = date.daysAway === 0;
  const links = dayDateLinks(date);
  return (
    <li
      data-day-date={date.id}
      className={`relative flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors ${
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
          <Link
            href={links.date}
            className="truncate rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
          >
            {date.name}
          </Link>
          <time
            dateTime={date.on}
            className={`ml-auto shrink-0 text-xs ${today ? 'font-medium text-content' : 'text-muted'}`}
          >
            {daysAwayWords(date.daysAway, locale)}
          </time>
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          <Whose date={date} seatHref={links.seat} />
        </span>
        {date.notes ? (
          <span className="mt-0.5 block truncate text-xs text-faint">{date.notes}</span>
        ) : null}
      </span>
    </li>
  );
}

/** "As {seat}, {workspace}" with the seat a link of its own, or "For everyone, {workspace}". */
function Whose({ date, seatHref }: { date: MyOrgDate; seatHref: string | null }) {
  const { t } = useT();
  if (!date.seatName)
    return <>{t('orgDates.day.forEveryone', { workspace: date.workspaceName })}</>;
  // The seat left unfilled, so it can be the link: "As ", the seat, ", Senate".
  const parts = seatHref
    ? splitAround(t('orgDates.day.as', { workspace: date.workspaceName }), SEAT_PLACEHOLDER)
    : null;
  if (!parts || !seatHref) {
    return <>{t('orgDates.day.as', { seat: date.seatName, workspace: date.workspaceName })}</>;
  }
  return (
    <>
      {parts.before}
      <Link
        href={seatHref}
        className="relative z-10 rounded underline decoration-line underline-offset-2 hover:text-content hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        {date.seatName}
      </Link>
      {parts.after}
    </>
  );
}
