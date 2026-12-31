'use client';

import { UsersThreeIcon } from '@phosphor-icons/react';
import { contracts, quorumRiskOnCard } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Meeting } from './types.ts';
import { MY_QUORUM_RISKS_KEY } from './use-meetings.ts';

/**
 * Quorum at risk before a meeting (organization mode): from the answers so
 * far, fewer voting seats said yes than quorum needs. A heads-up in counts
 * only; who answered what is on the meeting's attendee list.
 */

/** Answers change as people reply, and replying asks again: a few minutes at most. */
const MY_QUORUM_RISKS_STALE_MS = 5 * 60_000;

/** A quiet line on a meeting's card; nothing unless quorum is at risk within a week of the start. */
export function QuorumRiskLine({
  outlook,
  startsAt,
}: {
  outlook: Meeting['quorumOutlook'];
  startsAt: string;
}) {
  const { plural } = useT();
  if (!outlook?.atRisk || !quorumRiskOnCard(new Date(startsAt), new Date())) return null;
  const line = plural('meeting.quorumRisk.line', outlook.seats, {
    yes: outlook.yes,
    needed: outlook.needed,
  });
  const unanswered =
    outlook.unanswered > 0 ? plural('meeting.quorumRisk.unanswered', outlook.unanswered) : null;
  return (
    <p className="mt-0.5 text-xs tabular-nums text-muted" data-quorum-risk>
      {unanswered ? `${line} ${unanswered}` : line}
    </p>
  );
}

/** A meeting's next start as the row says it: "Thu 14 Jan, 18:00". */
const meetingDay = (startsAt: string) =>
  dateFormat({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(startsAt));

/**
 * Quorum at risk on Your day, for a meeting's organiser and for owners and
 * admins: the meetings starting today or tomorrow, in every workspace in
 * organization mode, where fewer voting seats said yes than quorum needs.
 * Each row opens the meeting. Nothing at all when there are none.
 */
export function DayQuorumRisks({ now }: { now: Date | null }) {
  const { t, plural } = useT();
  const mine = useQuery({
    queryKey: MY_QUORUM_RISKS_KEY,
    queryFn: () => call(contracts['meetings.quorumRisks']),
    staleTime: MY_QUORUM_RISKS_STALE_MS,
    enabled: now !== null,
  });
  const list = mine.data?.meetings ?? [];
  if (!now || list.length === 0) return null;
  return (
    <section aria-label={t('meeting.quorumRisk.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {list.map((meeting) => (
          <li
            key={meeting.meetingId}
            data-day-quorum-risk={meeting.meetingId}
            className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
          >
            <UsersThreeIcon aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <Link
                href={`/workspaces/${meeting.workspaceId}/meetings#meeting-${meeting.meetingId}`}
                className="block text-pretty break-words rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
              >
                {plural('meeting.quorumRisk.day.title', meeting.outlook.seats, {
                  meeting: meeting.title,
                  yes: meeting.outlook.yes,
                })}
              </Link>
              <span className="mt-0.5 block truncate text-xs text-muted">
                {t('meeting.quorumRisk.day.when', {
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
