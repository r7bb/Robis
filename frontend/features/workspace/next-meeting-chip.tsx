'use client';

import Link from 'next/link';
import { nextMeeting } from '../../lib/next-meeting.ts';
import { meetingState } from '../../lib/today.ts';
import { useMinute, useTodayMeetings } from '../home/use-today-meetings.ts';

/**
 * Next up, in the top bar on every workspace page: the meeting under way or
 * starting within the hour, in any workspace, with Join near its time.
 * Nothing at all when there is neither, and it steps aside where the
 * breadcrumb has no room for it (globals.css).
 */
export function NextMeetingChip() {
  const now = useMinute();
  const meetings = useTodayMeetings(now);
  const next = now && meetings.data ? nextMeeting(meetings.data.meetings, now) : null;
  if (!now || !next) return null;
  const { meeting } = next;
  const joinable =
    meeting.joinUrl &&
    meetingState(new Date(meeting.startsAt), meeting.durationMinutes, now) !== 'later';
  const when = next.state === 'now' ? `${next.minutesLeft} min left` : `in ${next.minutesAway} min`;
  return (
    <span className="crumb-next ml-2 min-w-0 shrink items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 py-0.5 pl-2.5 pr-1 text-xs">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${next.state === 'now' ? 'bg-emerald-400' : 'bg-accent'}`}
      />
      <Link
        href={`/workspaces/${meeting.workspaceId}/meetings`}
        title={meeting.title}
        className="min-w-0 truncate text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {meeting.title}
      </Link>
      <span className="shrink-0 text-muted">{when}</span>
      {joinable ? (
        <a
          href={meeting.joinUrl ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-full bg-accent px-2 py-0.5 font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          Join
        </a>
      ) : (
        <span className="w-1" aria-hidden="true" />
      )}
    </span>
  );
}
