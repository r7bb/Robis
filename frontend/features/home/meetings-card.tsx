'use client';

import Link from 'next/link';
import { formatClock } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Vars } from '../../lib/i18n/translate.ts';
import { meetingState } from '../../lib/today.ts';
import { useMinute } from '../../lib/use-minute.ts';
import { CardLoading, HOME_TIME, HomeCard } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';
import { type TodayMeeting, useTodayMeetings } from './use-today-meetings.ts';

const MINUTE = 60_000;
/** Within this, "in 12 min"; further off, the clock time is enough. */
const SOON_SAYING_MINUTES = 60;

type State = ReturnType<typeof meetingState>;

/**
 * Every meeting today across your workspaces, in time order: the ones still
 * to come in full, those over faded, the one under way marked, and a Join
 * button once it is about to start. The same request Your day reads.
 */
export function MeetingsCard() {
  const now = useMinute();
  const { t, plural } = useT();
  const meetings = useTodayMeetings(now);
  const list = meetings.data
    ? [...meetings.data.meetings].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    : [];
  const ahead = now
    ? list.filter((m) => meetingState(new Date(m.startsAt), m.durationMinutes, now) !== 'over')
        .length
    : 0;

  return (
    <HomeCard
      id="home-meetings"
      tint={WIDGET_TINTS.meetings}
      title={t('meetings.title')}
      aside={
        list.length > 0 ? (
          <span className="text-xs tabular-nums">
            {ahead === 0 ? t('meetings.allDone') : plural('meetings.toGo', ahead)}
          </span>
        ) : null
      }
    >
      {!now || meetings.isPending ? (
        <CardLoading />
      ) : meetings.isError ? (
        <p role="alert" className="text-sm text-faint">
          {t('meetings.loadFailed')}{' '}
          <button
            type="button"
            onClick={() => meetings.refetch()}
            className="underline underline-offset-2 hover:text-content"
          >
            {t('inbox.tryAgain')}
          </button>
        </p>
      ) : list.length === 0 ? (
        <p className="text-sm leading-relaxed text-faint">{t('meetings.none')}</p>
      ) : (
        // Rows reach out by their own padding, so their words share the card's edge.
        <ol className="-mx-3 space-y-1">
          {list.map((meeting) => (
            <MeetingRow
              key={meeting.id}
              meeting={meeting}
              state={meetingState(new Date(meeting.startsAt), meeting.durationMinutes, now)}
              now={now}
            />
          ))}
        </ol>
      )}
    </HomeCard>
  );
}

type Say = (key: MessageKey, vars?: Vars) => string;

/** Where a meeting stands, in a few words. */
function standing(meeting: TodayMeeting, state: State, now: Date, t: Say): string {
  if (meeting.myResponse === 'no') return t('meetings.saidNo');
  const start = new Date(meeting.startsAt);
  const end = new Date(start.getTime() + meeting.durationMinutes * MINUTE);
  if (state === 'over') return t('meetings.over');
  if (state === 'now') return t('meetings.underWay', { time: formatClock(end) });
  const minutes = Math.round((start.getTime() - now.getTime()) / MINUTE);
  return minutes <= SOON_SAYING_MINUTES
    ? t('meetings.inMinutes', { count: minutes })
    : t('meetings.minutes', { count: meeting.durationMinutes });
}

function MeetingRow({ meeting, state, now }: { meeting: TodayMeeting; state: State; now: Date }) {
  const { t } = useT();
  const start = new Date(meeting.startsAt);
  const faded = state === 'over' || meeting.myResponse === 'no';
  const joinable = meeting.joinUrl && (state === 'now' || state === 'soon');
  return (
    <li
      className={`flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-content/5 ${faded ? 'opacity-60' : ''}`}
    >
      <time dateTime={start.toISOString()} className={`w-[4.5rem] shrink-0 ${HOME_TIME}`}>
        {formatClock(start)}
      </time>
      <Link
        href={`/workspaces/${meeting.workspaceId}/meetings`}
        className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className="block truncate text-sm text-content">{meeting.title}</span>
        <span className="mt-0.5 flex min-w-0 gap-2 text-xs text-muted">
          {/* The one under way is marked by its words ("Under way until"), not its time. */}
          <span className={`shrink-0 ${state === 'now' ? 'font-medium text-content' : ''}`}>
            {standing(meeting, state, now, t)}
          </span>
          <span className="min-w-0 truncate text-faint">{meeting.workspaceName}</span>
        </span>
      </Link>
      {joinable ? (
        <a
          href={meeting.joinUrl!}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 shrink-0 items-center rounded-md bg-accent px-3 text-xs font-medium text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0 sm:py-1"
        >
          {t('meetings.join')}
          <span className="sr-only"> {meeting.title}</span>
        </a>
      ) : null}
    </li>
  );
}
