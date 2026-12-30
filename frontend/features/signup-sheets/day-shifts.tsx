'use client';

import { HandHeartIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { formatTimeOfDay } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { signupSheetHref } from '../calendar/week-signups.ts';
import { daysAwayWords, localDay } from '../org-dates/org-date-model.ts';
import { type MyShift, useMyShifts } from './use-signup-sheets.ts';

/**
 * Your sign-up shifts on Your day: each shift you hold a place on today
 * or tomorrow, across your workspaces, below the yearly dates and in their
 * style. Never a waitlist. Nothing at all when there are none, so a day
 * without shifts looks as it always did.
 */
export function DayShifts({ now }: { now: Date | null }) {
  const { t } = useT();
  const mine = useMyShifts(now ? localDay(now) : null);
  const shifts = mine.data?.shifts ?? [];
  if (shifts.length === 0) return null;
  return (
    <section aria-label={t('signups.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {shifts.map((shift) => (
          <DayShift key={shift.signupId} shift={shift} />
        ))}
      </ul>
    </section>
  );
}

/** One shift: its label and sheet link to the sheet, over the whole row. */
function DayShift({ shift }: { shift: MyShift }) {
  const { t, locale } = useT();
  const today = shift.daysAway === 0;
  const times =
    shift.startsAt && shift.endsAt
      ? t('signups.day.time', {
          from: formatTimeOfDay(shift.startsAt),
          to: formatTimeOfDay(shift.endsAt),
        })
      : null;
  const details = [times, shift.place, shift.workspaceName].filter(Boolean).join(', ');
  return (
    <li
      data-day-shift={shift.signupId}
      className={`relative flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors ${
        today ? 'bg-accent/10 hover:bg-accent/15' : 'bg-content/[0.03] hover:bg-content/[0.07]'
      }`}
    >
      <HandHeartIcon
        aria-hidden="true"
        size={16}
        weight={today ? 'fill' : 'regular'}
        className={`mt-0.5 shrink-0 ${today ? 'text-accent-soft' : 'text-muted'}`}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <Link
            href={signupSheetHref(shift.workspaceId, shift.sheetId)}
            className="truncate rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
          >
            {t('signups.day.shift', { label: shift.label, sheet: shift.sheetTitle })}
          </Link>
          <time
            dateTime={shift.heldOn}
            className={`ml-auto shrink-0 text-xs ${today ? 'font-medium text-content' : 'text-muted'}`}
          >
            {daysAwayWords(shift.daysAway, locale)}
          </time>
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">{details}</span>
      </span>
    </li>
  );
}
