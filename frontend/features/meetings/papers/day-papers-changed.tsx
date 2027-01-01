'use client';

import { NotePencilIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { meetingDay } from './day-papers.tsx';
import { papersChangedTitle } from './papers-changed-model.ts';
import { papersHref } from './papers-to-send-model.ts';
import { MY_PAPERS_CHANGED_KEY } from './use-papers.ts';

/** Words change seldom, and telling or sending asks again: a few minutes at most. */
const MY_PAPERS_CHANGED_STALE_MS = 5 * 60_000;

/**
 * Changed papers on Your day, beside the papers to send: each meeting in
 * the next week, in every workspace, whose papers you may send and were
 * sent, where a paper you may open changed since, with how many. Each row
 * opens the meeting's papers, where telling people it changed, or sending
 * the papers again, takes it off here. Nothing at all when there are none.
 */
export function DayPapersChanged({ now }: { now: Date | null }) {
  const { t, locale } = useT();
  const mine = useQuery({
    queryKey: MY_PAPERS_CHANGED_KEY,
    queryFn: () => call(contracts['meetingPapers.changedMine']),
    staleTime: MY_PAPERS_CHANGED_STALE_MS,
    enabled: now !== null,
  });
  const meetings = mine.data?.meetings ?? [];
  if (!now || meetings.length === 0) return null;
  return (
    <section aria-label={t('papersChanged.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {meetings.map((meeting) => (
          <li
            key={meeting.meetingId}
            data-day-papers-changed={meeting.meetingId}
            className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
          >
            <NotePencilIcon aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <Link
                href={papersHref(meeting)}
                className="block min-h-6 truncate rounded text-sm leading-6 text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
              >
                {papersChangedTitle(meeting, locale)}
              </Link>
              <span className="mt-0.5 block truncate text-xs text-muted">
                {t('papersToSend.day.when', {
                  day: meetingDay(meeting.startsAt),
                  workspace: meeting.workspaceName,
                })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
