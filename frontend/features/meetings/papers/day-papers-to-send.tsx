'use client';

import { PaperPlaneTiltIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { meetingDay } from './day-papers.tsx';
import { papersToSendHref, papersToSendLine, papersToSendWarns } from './papers-to-send-model.ts';
import { MY_PAPERS_TO_SEND_KEY } from './use-papers.ts';

/** Papers and agendas change seldom, and saving either asks again: a few minutes at most. */
const MY_PAPERS_TO_SEND_STALE_MS = 5 * 60_000;

/**
 * Papers to send on Your day, the organiser's side of the papers to hand
 * in: each meeting in the next week, in every workspace, whose papers you
 * may send and have not, with how many papers it has and how many items
 * still wait for theirs (late ones in a warning tone), or that they are
 * ready to send. Each row opens the meeting's papers, where sending them
 * takes it off here; while nobody else who would get them is asked, it
 * says so and opens the meeting, where people are asked. Nothing at all
 * when there are none.
 */
export function DayPapersToSend({ now }: { now: Date | null }) {
  const { t, locale } = useT();
  const mine = useQuery({
    queryKey: MY_PAPERS_TO_SEND_KEY,
    queryFn: () => call(contracts['meetingPapers.toSendMine']),
    staleTime: MY_PAPERS_TO_SEND_STALE_MS,
    enabled: now !== null,
  });
  const meetings = mine.data?.meetings ?? [];
  if (!now || meetings.length === 0) return null;
  return (
    <section aria-label={t('papersToSend.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {meetings.map((meeting) => {
          const warns = papersToSendWarns(meeting);
          return (
            <li
              key={meeting.meetingId}
              data-day-papers-to-send={meeting.meetingId}
              className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
            >
              <PaperPlaneTiltIcon
                aria-hidden="true"
                size={16}
                className={`mt-0.5 shrink-0 ${warns ? 'text-amber-300' : 'text-muted'}`}
              />
              <span className="min-w-0 flex-1">
                <Link
                  href={papersToSendHref(meeting)}
                  className="block min-h-6 truncate rounded text-sm leading-6 text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
                >
                  {t('papersToSend.day.title', { meeting: meeting.meetingTitle })}
                </Link>
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {t('papersToSend.day.when', {
                    day: meetingDay(meeting.startsAt),
                    workspace: meeting.workspaceName,
                  })}
                </span>
                <span
                  className={`mt-0.5 block truncate text-xs ${warns ? 'font-medium text-amber-300' : 'text-muted'}`}
                >
                  {papersToSendLine(meeting, locale)}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
