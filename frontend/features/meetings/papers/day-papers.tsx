'use client';

import { BookOpenTextIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../../lib/api.ts';
import { dateFormat } from '../../../lib/i18n/format.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { MY_MEETING_PAPERS_KEY } from './use-papers.ts';

/** Papers change seldom, and marking one read asks again: a few minutes at most. */
const MY_PAPERS_STALE_MS = 5 * 60_000;

/** A meeting's next start as the row says it: "Thu 2 Jan, 14:00". */
export const meetingDay = (startsAt: string) =>
  dateFormat({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(startsAt));

/**
 * Papers to read on Your day: the meetings in the next week, in every
 * workspace, that carry papers you have not marked as read, below the
 * document reviews and in their style; a paper back because its words
 * changed since you read it says so. Each row opens the meeting, where
 * marking a paper read takes it off here. Nothing at all when there are none.
 */
export function DayPapers({ now }: { now: Date | null }) {
  const { t, plural } = useT();
  const mine = useQuery({
    queryKey: MY_MEETING_PAPERS_KEY,
    queryFn: () => call(contracts['meetingPapers.mine']),
    staleTime: MY_PAPERS_STALE_MS,
    enabled: now !== null,
  });
  const meetings = mine.data?.meetings ?? [];
  if (!now || meetings.length === 0) return null;
  return (
    <section aria-label={t('meetingPapers.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {meetings.map((meeting) => {
          const someRead = meeting.unread.length < meeting.total;
          return (
            <li
              key={meeting.meetingId}
              data-day-papers={meeting.meetingId}
              className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
            >
              <BookOpenTextIcon
                aria-hidden="true"
                size={16}
                className="mt-0.5 shrink-0 text-muted"
              />
              <span className="min-w-0 flex-1">
                <Link
                  href={`/workspaces/${meeting.workspaceId}/meetings#meeting-${meeting.meetingId}`}
                  className="block min-h-6 truncate rounded text-sm leading-6 text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
                >
                  {plural(
                    someRead ? 'meetingPapers.day.more' : 'meetingPapers.day.title',
                    meeting.unread.length,
                    { meeting: meeting.title },
                  )}
                </Link>
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {t('meetingPapers.day.when', {
                    day: meetingDay(meeting.startsAt),
                    workspace: meeting.workspaceName,
                  })}
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {meeting.unread
                    .map((paper) =>
                      paper.changed
                        ? t('meetingPapers.day.changedTitle', { title: paper.title })
                        : paper.title,
                    )
                    .join(', ')}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
