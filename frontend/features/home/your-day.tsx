'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatClock } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meetingState } from '../../lib/today.ts';
import { useMinute } from '../../lib/use-minute.ts';
import { DayDelegations } from '../delegations/day-delegations.tsx';
import { DayConfirms } from '../documents/confirm/day-confirms.tsx';
import { DayReviews } from '../documents/day-reviews.tsx';
import { DayInterests } from '../interests/day-interests.tsx';
import { DayPapersDue } from '../meetings/agenda/day-papers-due.tsx';
import { DayPapers } from '../meetings/papers/day-papers.tsx';
import { DayPapersChanged } from '../meetings/papers/day-papers-changed.tsx';
import { DayPapersToSend } from '../meetings/papers/day-papers-to-send.tsx';
import { DayQuorumRisks } from '../meetings/quorum-risk.tsx';
import { DayDates } from '../org-dates/day-dates.tsx';
import { localDay } from '../org-dates/org-date-model.ts';
import { DayResolutions } from '../resolutions/day-resolutions.tsx';
import { DayRisks } from '../risks/day-risks.tsx';
import { shiftsForPlan } from '../signup-sheets/day-shift-plan.ts';
import { DayShifts } from '../signup-sheets/day-shifts.tsx';
import { useMyShifts } from '../signup-sheets/use-signup-sheets.ts';
import { DaySurveys } from '../surveys/day-surveys.tsx';
import { type DaySlot, earlyNote, planDay, todayAt } from './day-plan.ts';
import { CardLoading, HOME_TIME, HomeCard, MoreToggle } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';
import type { AssignedIssue } from './use-overview.ts';
import { type TodayMeeting, useTodayMeetings } from './use-today-meetings.ts';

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
 * Above it all, the organization calendar's yearly dates on your day (O7),
 * the sign-up shifts you hold a place on today and tomorrow, the
 * documents yours to review that are due or coming up, the documents you
 * are asked to confirm you have read, the surveys waiting for your
 * answers, the risks you own that are due for
 * review, the delegations due for review where you keep the register
 * (owners and admins), the registers of interests you are due to confirm
 * (never, a year or more ago, or changed since), the papers you present
 * still to hand in, the meetings whose papers you may send and have not,
 * the papers to read before meetings, and the written
 * resolutions waiting on your seat.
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
  const { t } = useT();
  const meetings = useTodayMeetings(now);
  // The same query DayShifts reads, so one request serves both.
  const shifts = useMyShifts(now ? localDay(now) : null);
  const byId = new Map((meetings.data?.meetings ?? []).map((m) => [m.id, m]));
  const slots =
    now && meetings.data
      ? planDay(
          now,
          [
            ...meetings.data.meetings.map((m) => ({
              id: m.id,
              title: m.title,
              startsAt: new Date(m.startsAt),
              minutes: m.durationMinutes,
            })),
            ...shiftsForPlan(shifts.data?.shifts ?? [], now),
          ],
          issues,
          { startHour: START_HOUR, endHour: END_HOUR },
        )
      : [];

  return (
    <HomeCard
      id="home-your-day"
      tint={WIDGET_TINTS['your-day']}
      title={t('day.title')}
      aside={now ? <NextUp slots={slots} now={now} /> : null}
    >
      <DayDates now={now} />
      <DayShifts now={now} />
      <DayReviews now={now} />
      <DayConfirms now={now} />
      <DaySurveys now={now} />
      <DayRisks now={now} />
      <DayDelegations now={now} />
      <DayInterests now={now} />
      <DayPapersDue now={now} />
      <DayPapersToSend now={now} />
      <DayPapersChanged now={now} />
      <DayPapers now={now} />
      <DayQuorumRisks now={now} />
      <DayResolutions now={now} />
      {!now || loading || meetings.isPending ? (
        <CardLoading />
      ) : meetings.isError ? (
        <p className="text-sm text-faint">{t('day.loadFailed')}</p>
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
  const { t } = useT();
  if (now.getHours() >= END_HOUR) {
    return <p className="text-sm leading-relaxed text-faint">{t('day.over')}</p>;
  }
  if (slots.length === 0) {
    return <p className="text-sm leading-relaxed text-faint">{t('day.open')}</p>;
  }
  const dayStart = todayAt(now, START_HOUR);
  const note = earlyNote(slots, now, dayStart);
  const early = note !== null;
  // Before the day starts the bar runs from the first thing in it.
  const first = slots[0]?.start ?? dayStart;
  const from = early ? (first < dayStart ? first : dayStart) : now;
  const shown = all ? slots : slots.slice(0, SHOWN);
  return (
    <>
      {note ? (
        <p className="mb-3 text-sm text-muted">
          {note.kind === 'meeting-now'
            ? t('day.beforeYourDay', { title: note.title })
            : t('day.startsAt', { time: formatClock(dayStart) })}
        </p>
      ) : null}
      <DayBar slots={slots} from={from} fromLabel={early ? formatClock(from) : t('day.now')} />
      <ol className="mt-4 space-y-1.5">
        {shown.map((slot, index) => (
          <li
            key={`${slot.kind}-${slot.kind === 'focus' ? slot.issue.id : slot.meeting.id}`}
            // Wide enough for the longest clock ("10:45 a. m.") on one line.
            className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-3"
          >
            <span className="grid pt-2">
              <time dateTime={slot.start.toISOString()} className={HOME_TIME}>
                {formatClock(slot.start)}
              </time>
              {index === 0 ? (
                <span className="mt-0.5 text-xs font-medium text-content">
                  {t(slot.start <= now ? 'day.now' : 'day.next')}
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
      <p className="mt-3 text-xs text-faint">{t('day.note')}</p>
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
  const { t, plural } = useT();
  const end = todayAt(from, END_HOUR);
  const span = end.getTime() - from.getTime();
  const meetings = slots.filter((s) => s.kind === 'meeting' && !s.meeting.shift).length;
  const focus = slots.filter((s) => s.kind === 'focus').length;
  return (
    <div>
      <p className="sr-only">
        {t('day.shape', {
          meetings: plural('day.meetings', meetings),
          focus: plural('day.focusBlocks', focus),
          time: formatClock(end),
        })}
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
      <div aria-hidden="true" className="mt-1 flex justify-between">
        <span className={HOME_TIME}>{fromLabel}</span>
        <span className={HOME_TIME}>{formatClock(end)}</span>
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
  const { t } = useT();
  return (
    <Link
      href={`/workspaces/${issue.workspaceId}/issues/${issue.id}`}
      className="block rounded-lg border-l-2 bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      style={{ borderLeftColor: accent ? `rgb(${accent})` : undefined }}
    >
      <span className="block truncate text-sm text-content">{issue.title}</span>
      <span className="mt-0.5 block truncate text-xs text-muted">
        {t('day.focusFor', { count: minutesOf(slot) })}{' '}
        <span className="font-mono text-faint">{issue.key}</span>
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
  const { t } = useT();
  // A shift has no meeting row: its own times say whether it is under way.
  const state = meeting
    ? meetingState(new Date(meeting.startsAt), meeting.durationMinutes, now)
    : slot.meeting.shift
      ? meetingState(slot.meeting.startsAt, slot.meeting.minutes, now)
      : 'later';
  return (
    <div className="flex items-center gap-2 rounded-lg border-l-2 border-accent bg-accent/10 px-3 py-2">
      <Link
        href={
          meeting
            ? `/workspaces/${meeting.workspaceId}/meetings`
            : (slot.meeting.shift?.href ?? '#')
        }
        className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className="block truncate text-sm text-content hover:underline">
          {slot.meeting.title}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {t(
            state === 'now'
              ? 'day.underWayUntil'
              : slot.meeting.shift
                ? 'day.shiftUntil'
                : 'day.meetingUntil',
            { time: formatClock(slot.end) },
          )}
          {meeting ? `, ${meeting.workspaceName}` : ''}
          {slot.meeting.shift ? `, ${slot.meeting.shift.workspaceName}` : ''}
        </span>
      </Link>
      {meeting?.joinUrl && state !== 'later' ? (
        <a
          href={meeting.joinUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {t('meetings.join')}
        </a>
      ) : null}
    </div>
  );
}

/** One line beside the title: what is on now, or what comes next and when. */
function NextUp({ slots, now }: { slots: readonly Slot[]; now: Date }) {
  const { t } = useT();
  const meeting = slots.find((s) => s.kind === 'meeting');
  if (!meeting) return null;
  const on = meeting.start.getTime() <= now.getTime();
  const inMinutes = Math.round((meeting.start.getTime() - now.getTime()) / MINUTE);
  const title = meeting.meeting.title;
  return (
    <span className="truncate text-xs">
      {on
        ? t('day.nextUntil', { title, time: formatClock(meeting.end) })
        : inMinutes <= 60
          ? t('day.nextIn', { title, count: inMinutes })
          : t('day.nextAt', { title, time: formatClock(meeting.start) })}
    </span>
  );
}
