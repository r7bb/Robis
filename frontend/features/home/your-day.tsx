'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatClock } from '../../lib/i18n/format.ts';
import { meetingState } from '../../lib/today.ts';
import { type DaySlot, planDay, todayAt } from './day-plan.ts';
import { CardLoading, HomeCard, MoreToggle } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';
import type { AssignedIssue } from './use-overview.ts';
import { type TodayMeeting, useMinute, useTodayMeetings } from './use-today-meetings.ts';

/** The working day, on the browser's clock. */
const START_HOUR = 9;
const END_HOUR = 18;
/** Slots shown before the rest is offered: about the morning. */
const SHOWN = 5;
const MINUTE = 60_000;

type Slot = DaySlot<AssignedIssue>;

/**
 * Plan my day: the rest of today from now (or nine, in the small hours) to
 * six, meetings at their times
 * and the gaps between them given to the issues assigned to you, what is
 * due first, in focus blocks with a break after each. A bar across the top
 * shows the shape of the day at a glance; the list below says what is when.
 */
export function YourDay({
  issues,
  loading,
  accentBy,
}: {
  issues: readonly AssignedIssue[];
  loading: boolean;
  accentBy: ReadonlyMap<string, string>;
}) {
  const now = useMinute();
  const meetings = useTodayMeetings(now);
  const byId = new Map((meetings.data?.meetings ?? []).map((m) => [m.id, m]));
  const slots =
    now && meetings.data
      ? planDay(
          now,
          meetings.data.meetings.map((m) => ({
            id: m.id,
            title: m.title,
            startsAt: new Date(m.startsAt),
            minutes: m.durationMinutes,
          })),
          issues,
          { startHour: START_HOUR, endHour: END_HOUR },
        )
      : [];

  return (
    <HomeCard
      id="home-your-day"
      tint={WIDGET_TINTS['your-day']}
      title="Your day"
      aside={now ? <NextUp slots={slots} now={now} /> : null}
    >
      {!now || loading || meetings.isPending ? (
        <CardLoading />
      ) : meetings.isError ? (
        <p className="text-sm text-faint">
          Today’s meetings could not be loaded, so there is no plan yet.
        </p>
      ) : (
        <DayBody slots={slots} now={now} byId={byId} accentBy={accentBy} />
      )}
    </HomeCard>
  );
}

function DayBody({
  slots,
  now,
  byId,
  accentBy,
}: {
  slots: readonly Slot[];
  now: Date;
  byId: ReadonlyMap<string, TodayMeeting>;
  accentBy: ReadonlyMap<string, string>;
}) {
  const [all, setAll] = useState(false);
  if (now.getHours() >= END_HOUR) {
    return (
      <p className="text-sm leading-relaxed text-faint">
        The working day is over. Tomorrow’s plan appears here in the morning.
      </p>
    );
  }
  if (slots.length === 0) {
    return (
      <p className="text-sm leading-relaxed text-faint">
        No meetings and nothing assigned to you: the rest of the day is open.
      </p>
    );
  }
  const dayStart = todayAt(now, START_HOUR);
  const early = now < dayStart;
  // Before the day starts the bar runs from the first thing in it.
  const first = slots[0]?.start ?? dayStart;
  const from = early ? (first < dayStart ? first : dayStart) : now;
  const shown = all ? slots : slots.slice(0, SHOWN);
  return (
    <>
      {early ? (
        <p className="mb-3 text-sm text-muted">Your day starts at {formatClock(dayStart)}.</p>
      ) : null}
      <DayBar slots={slots} from={from} fromLabel={early ? formatClock(from) : 'Now'} />
      <ol className="mt-4 space-y-1.5">
        {shown.map((slot, index) => (
          <li
            key={`${slot.kind}-${slot.kind === 'focus' ? slot.issue.id : slot.meeting.id}`}
            className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-3"
          >
            <span className="grid pt-2 font-mono text-xs text-faint">
              <time dateTime={slot.start.toISOString()}>{formatClock(slot.start)}</time>
              {index === 0 ? (
                <span className="mt-0.5 font-sans font-medium text-content">
                  {slot.start <= now ? 'Now' : 'Next'}
                </span>
              ) : null}
            </span>
            {slot.kind === 'meeting' ? (
              <MeetingBlock slot={slot} meeting={byId.get(slot.meeting.id)} now={now} />
            ) : (
              <FocusBlock slot={slot} accent={accentBy.get(slot.issue.workspaceId)} />
            )}
          </li>
        ))}
      </ol>
      {slots.length > SHOWN ? (
        <MoreToggle
          open={all}
          more={slots.length - SHOWN}
          onToggle={() => setAll((open) => !open)}
        />
      ) : null}
      <p className="mt-3 text-xs text-faint">
        Focus follows what is due first, with ten minutes’ break after each block.
      </p>
    </>
  );
}

const minutesOf = (slot: Slot) => Math.round((slot.end.getTime() - slot.start.getTime()) / MINUTE);

/** The shape of the rest of the day: meetings solid, focus lighter, free time bare. */
function DayBar({
  slots,
  from,
  fromLabel,
}: {
  slots: readonly Slot[];
  /** Where the bar starts: now, or the start of the day while it is early. */
  from: Date;
  fromLabel: string;
}) {
  const end = todayAt(from, END_HOUR);
  const span = end.getTime() - from.getTime();
  const meetings = slots.filter((s) => s.kind === 'meeting').length;
  const focus = slots.length - meetings;
  return (
    <div>
      <p className="sr-only">
        {meetings} {meetings === 1 ? 'meeting' : 'meetings'} and {focus} focus{' '}
        {focus === 1 ? 'block' : 'blocks'} before {formatClock(end)}.
      </p>
      <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-full bg-surface">
        {slots.map((slot) => {
          const left = Math.max(0, (slot.start.getTime() - from.getTime()) / span) * 100;
          const width = Math.min(
            100 - left,
            ((slot.end.getTime() - slot.start.getTime()) / span) * 100,
          );
          return (
            <span
              key={`${slot.kind}-${slot.start.getTime()}`}
              className={`absolute inset-y-0 rounded-full ${slot.kind === 'meeting' ? 'bg-accent' : 'bg-accent/35'}`}
              style={{ left: `${left}%`, width: `${width}%` }}
            />
          );
        })}
      </div>
      <div
        aria-hidden="true"
        className="mt-1 flex justify-between font-mono text-[10px] text-faint"
      >
        <span>{fromLabel}</span>
        <span>{formatClock(end)}</span>
      </div>
    </div>
  );
}

function FocusBlock({
  slot,
  accent,
}: {
  slot: Extract<Slot, { kind: 'focus' }>;
  accent: string | undefined;
}) {
  const { issue } = slot;
  return (
    <Link
      href={`/workspaces/${issue.workspaceId}/issues/${issue.id}`}
      className="block rounded-lg border-l-2 bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      style={{ borderLeftColor: accent ? `rgb(${accent})` : undefined }}
    >
      <span className="block truncate text-sm text-content">{issue.title}</span>
      <span className="mt-0.5 block truncate text-xs text-muted">
        Focus, {minutesOf(slot)} min <span className="font-mono text-faint">{issue.key}</span>
      </span>
    </Link>
  );
}

function MeetingBlock({
  slot,
  meeting,
  now,
}: {
  slot: Extract<Slot, { kind: 'meeting' }>;
  meeting: TodayMeeting | undefined;
  now: Date;
}) {
  const state = meeting
    ? meetingState(new Date(meeting.startsAt), meeting.durationMinutes, now)
    : 'later';
  return (
    <div className="flex items-center gap-2 rounded-lg border-l-2 border-accent bg-accent/10 px-3 py-2">
      <Link
        href={meeting ? `/workspaces/${meeting.workspaceId}/meetings` : '#'}
        className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className="block truncate text-sm text-content hover:underline">
          {slot.meeting.title}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {state === 'now' ? 'Under way' : 'Meeting'}, until {formatClock(slot.end)}
          {meeting ? `, ${meeting.workspaceName}` : ''}
        </span>
      </Link>
      {meeting?.joinUrl && state !== 'later' ? (
        <a
          href={meeting.joinUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          Join
        </a>
      ) : null}
    </div>
  );
}

/** One line beside the title: what is on now, or what comes next and when. */
function NextUp({ slots, now }: { slots: readonly Slot[]; now: Date }) {
  const meeting = slots.find((s) => s.kind === 'meeting');
  if (!meeting) return null;
  const on = meeting.start.getTime() <= now.getTime();
  const inMinutes = Math.round((meeting.start.getTime() - now.getTime()) / MINUTE);
  return (
    <span className="truncate text-xs">
      {on
        ? `${meeting.meeting.title} until ${formatClock(meeting.end)}`
        : `${meeting.meeting.title} ${inMinutes <= 60 ? `in ${inMinutes} min` : `at ${formatClock(meeting.start)}`}`}
    </span>
  );
}
