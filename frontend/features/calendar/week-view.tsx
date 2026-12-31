'use client';

import { contracts, instantOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { may } from '../../lib/permissions.ts';
import { useTimeZone } from '../../lib/use-time-zone.ts';
import { useAwayOn, useWorkspaceDaysOff } from '../work-days/use-days-off.ts';
import { useWorkspaceRole } from '../workspace/page-frame.tsx';
import { weekStepFor } from './calendar-keys.ts';
import { carriesDue, DUE_TYPE } from './due-drag.ts';
import { type Busy, busyTimes, slotOfSpan } from './free-time.ts';
import { FreeTimeBar, ShareFreeButton } from './free-time-bar.tsx';
import { hourWindow, nowInWindow, windowEdges } from './hour-window.ts';
import { MeetingPeek } from './meeting-peek.tsx';
import { OrgDateLines, orgDatesOn, type WeekOrgDate } from './org-date-lines.tsx';
import { SignupSheetLines } from './signup-sheet-lines.tsx';
import type { Span } from './use-create-drag.ts';
import { useDueMove } from './use-due-move.ts';
import { useFitHours } from './use-fit-hours.ts';
import { type FreeTime, useFreeTime } from './use-free-time.ts';
import { useWeekScheduling } from './use-week-scheduling.tsx';
import { useWeekSlide } from './use-week-slide.ts';
import {
  type Day,
  dateKey,
  dayLabel,
  isoWeek,
  isWeekend,
  nowOn,
  placeOn,
  sameDay,
  shiftWeeks,
  wallToday,
  weekdayLabel,
  weekOf,
  weekTitle,
} from './week-model.ts';
import {
  DayColumn,
  DueStrip,
  HourRail,
  meetingSwatch,
  type Occurrence,
  time,
} from './week-parts.tsx';
import { WeekPicker } from './week-picker.tsx';
import { sheetsOn, type WeekSignupSheet } from './week-signups.ts';

/**
 * The week (B8): the workspace's meetings laid out in your own time zone,
 * repeats included, and the issues due each day along the top. A grid on
 * a wide screen; a list of days on a phone. Today is marked, and a line
 * shows the time now.
 */

const MINUTE_MS = 60_000;
const shortDay = weekdayLabel;

/** The time now, ticking once a minute so the line for now moves. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function moveWeek(
  setAnchor: (next: (anchor: Date) => Date) => void,
  step: 'next' | 'previous' | 'today',
) {
  if (step === 'today') setAnchor(() => new Date());
  else setAnchor((anchor) => shiftWeeks(anchor, step === 'next' ? 1 : -1));
}

/**
 * J or N, K or P, and T move the week, and M opens a new meeting for whoever
 * may schedule one (newMeeting null otherwise), unless typing or a dialog
 * has the key.
 */
function useWeekKeys(
  setAnchor: (next: (anchor: Date) => Date) => void,
  newMeeting: (() => void) | null,
) {
  const startMeeting = useRef(newMeeting);
  startMeeting.current = newMeeting;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (busyElsewhere(event)) return;
      const step = weekStepFor(event);
      if (!step) return;
      const run = step === 'newMeeting' ? startMeeting.current : () => moveWeek(setAnchor, step);
      if (!run) return;
      event.preventDefault();
      run();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [setAnchor]);
}

/**
 * What a press and drag on a day's empty time does: in Share free time it
 * picks open time, for anyone; otherwise it draws a meeting, for whoever
 * may schedule one.
 */
function dragOnWeek(
  freeTime: FreeTime,
  busy: readonly Busy[],
  canSchedule: boolean,
  draw: (span: Span) => void,
) {
  if (!freeTime.on) return { canCreate: canSchedule, picks: undefined, onDrafted: draw };
  return {
    canCreate: true,
    picks: freeTime.slots,
    onDrafted: (span: Span) => freeTime.add(slotOfSpan(span), busy),
  };
}

const Chevron = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" fill="none">
    <path
      d={back ? 'M10 3 5 8l5 5' : 'm6 3 5 5-5 5'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Who is away on a day, in a few words: the name when one, the count when more. */
function AwayLine({ names }: { names: readonly string[] }) {
  const { t } = useT();
  if (!names.length) return null;
  const words =
    names.length === 1
      ? t('calendar.awayOne', { name: names[0]! })
      : t('calendar.awayMany', { count: names.length });
  return (
    <p className="truncate text-[0.6875rem] text-muted" title={names.join(', ')}>
      {words}
      {names.length > 1 ? <span className="sr-only">: {names.join(', ')}</span> : null}
    </p>
  );
}

function DayHeading({
  workspaceId,
  day,
  today,
  off,
  away,
  dates,
  sheets,
}: {
  workspaceId: string;
  day: Day;
  today: boolean;
  off: boolean;
  /** The names of those away that day. */
  away: readonly string[];
  /** The organization calendar's yearly dates that day (O7). */
  dates: readonly WeekOrgDate[];
  /** The sign-up sheets held that day. */
  sheets: readonly WeekSignupSheet[];
}) {
  const { t } = useT();
  return (
    <div className="px-2 pb-1 pt-2">
      <p className="flex items-baseline gap-1.5">
        <span
          className={`text-xs font-medium ${today ? 'text-accent-soft' : isWeekend(day) || off ? 'text-faint' : 'text-muted'}`}
        >
          {shortDay(day)}
        </span>
        <span
          className={`grid h-7 min-w-7 place-items-center rounded-full px-1 text-base font-semibold tabular-nums ${today ? 'bg-accent text-accent-contrast' : 'text-content'}`}
        >
          {day.day}
        </span>
        {today ? <span className="sr-only">{t('calendar.today')}</span> : null}
      </p>
      {/* Its own line, so a narrow column shows the words, not a clipped mark. */}
      {off ? <p className="truncate text-[0.6875rem] text-muted">{t('calendar.dayOff')}</p> : null}
      <AwayLine names={away} />
      <OrgDateLines dates={dates} />
      <SignupSheetLines workspaceId={workspaceId} sheets={sheets} />
    </div>
  );
}

type DueItem = { id: string; key: string; title: string };

function PhoneList({
  workspaceId,
  days,
  today,
  meetingsOn,
  dueOn,
  isOff,
  awayOn,
  datesOn,
  sheetsOnDay,
}: {
  workspaceId: string;
  days: Day[];
  today: Day;
  meetingsOn: (day: Day) => Occurrence[];
  dueOn: (day: Day) => DueItem[];
  isOff: (day: Day) => boolean;
  awayOn: (day: Day) => string[];
  datesOn: (day: Day) => WeekOrgDate[];
  sheetsOnDay: (day: Day) => WeekSignupSheet[];
}) {
  return (
    <ol className="space-y-2 sm:hidden">
      {days.map((day) => (
        <PhoneDay
          key={dateKey(day)}
          day={day}
          isToday={sameDay(day, today)}
          meetings={meetingsOn(day)}
          due={dueOn(day)}
          off={isOff(day)}
          away={awayOn(day)}
          dates={datesOn(day)}
          sheets={sheetsOnDay(day)}
          workspaceId={workspaceId}
        />
      ))}
    </ol>
  );
}

/**
 * One day on a phone. A day with nothing in it is a slim line, so a quiet
 * week is not seven tall boxes to scroll past; today keeps its full card,
 * so it is always easy to find.
 */
function PhoneDay({
  workspaceId,
  day,
  isToday,
  meetings,
  due,
  off,
  away,
  dates,
  sheets,
}: {
  workspaceId: string;
  day: Day;
  isToday: boolean;
  meetings: Occurrence[];
  due: DueItem[];
  /** One of the workspace's days off. */
  off: boolean;
  /** The names of those away that day. */
  away: readonly string[];
  /** The organization calendar's yearly dates that day (O7). */
  dates: readonly WeekOrgDate[];
  /** The sign-up sheets held that day. */
  sheets: readonly WeekSignupSheet[];
}) {
  const { t } = useT();
  const count = meetings.length + due.length + dates.length + sheets.length;
  if (!isToday && count === 0) {
    return (
      <li className="flex items-baseline gap-3 rounded-lg border border-line/60 px-3 py-2 text-sm">
        <span className="w-12 shrink-0 whitespace-nowrap text-center text-xs font-medium text-faint">
          {shortDay(day)}{' '}
          <span className="text-sm font-semibold tabular-nums text-muted">{day.day}</span>
        </span>
        <span className="text-faint">{t(off ? 'calendar.dayOff' : 'calendar.nothing')}</span>
        <span className="ml-auto min-w-0">
          <AwayLine names={away} />
        </span>
      </li>
    );
  }
  return (
    <li
      className={`flex gap-3 rounded-xl border p-3 ${isToday ? 'border-accent-soft/50 bg-accent/[0.06]' : 'border-line/70 bg-raised shadow-card'}`}
    >
      <div className="w-12 shrink-0 text-center">
        <p className={`text-xs font-medium ${isToday ? 'text-accent-soft' : 'text-faint'}`}>
          {shortDay(day)}
        </p>
        <p className="text-xl font-semibold tabular-nums text-content">{day.day}</p>
        {off ? <p className="text-[0.6875rem] text-muted">{t('calendar.dayOff')}</p> : null}
        <AwayLine names={away} />
      </div>
      <div className="min-w-0 flex-1">
        <OrgDateLines dates={dates} roomy />
        <SignupSheetLines workspaceId={workspaceId} sheets={sheets} roomy />
        <ul className="space-y-1.5 text-sm">
          {meetings.map((m) => (
            <li key={`${m.meetingId}-${m.week}`} className="flex items-center gap-2 text-content">
              <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 ${meetingSwatch(m)}`} />
              <span className="shrink-0 whitespace-nowrap tabular-nums text-faint">
                {time.format(new Date(m.startsAt))}
              </span>
              <span className="truncate">{m.title}</span>
            </li>
          ))}
          {due.map((issue) => (
            <li key={issue.id} className="truncate text-muted">
              {t('calendar.dueItem')} <span className="font-mono text-faint">{issue.key}</span>{' '}
              {issue.title}
            </li>
          ))}
          {count === 0 ? <li className="text-faint">{t('calendar.nothing')}</li> : null}
        </ul>
      </div>
    </li>
  );
}

export function WeekView({ workspaceId }: { workspaceId: string }) {
  const { t, plural } = useT();
  const zone = useTimeZone();
  const now = useNow();
  const today = wallToday(now, zone);
  const [anchor, setAnchor] = useState(() => new Date());
  const week = useMemo(() => weekOf(anchor, zone), [anchor, zone]);
  const weekKey = ['calendar-week', workspaceId, week.firstDay, zone];
  const data = useQuery({
    queryKey: weekKey,
    queryFn: () =>
      call(contracts['calendar.week'], {
        params: { workspaceId },
        query: {
          from: week.from.toISOString(),
          to: week.to.toISOString(),
          firstDay: week.firstDay,
          lastDay: week.lastDay,
        },
      }),
  });
  const meetings = data.data?.meetings ?? [];
  const issues = data.data?.issues ?? [];
  const dueOn = (day: Day) => issues.filter((issue) => issue.dueOn === dateKey(day));
  const datesOn = (day: Day) => orgDatesOn(data.data?.orgDates, dateKey(day));
  const sheetsOnDay = (day: Day) => sheetsOn(data.data?.signupSheets, dateKey(day));
  const { role } = useWorkspaceRole();
  const canMove = may(role, 'editIssue');
  const canSchedule = may(role, 'scheduleMeeting');
  const scheduling = useWeekScheduling(workspaceId, role);
  const awayOn = useAwayOn(workspaceId);
  const daysOff = useWorkspaceDaysOff(workspaceId);
  const isOff = useMemo(() => {
    const off = new Set(daysOff);
    return (day: Day) => off.has(dateKey(day));
  }, [daysOff]);
  useWeekKeys(setAnchor, canSchedule ? scheduling.fresh : null);
  // Share free time: leaving it puts focus back on its button.
  const shareButton = useRef<HTMLButtonElement>(null);
  const freeTime = useFreeTime({ onLeave: () => shareButton.current?.focus() });
  const busy = busyTimes(meetings);
  const drag = dragOnWeek(freeTime, busy, canSchedule, scheduling.draw);
  // The meeting whose card is open, and the block it opened from.
  // Tied to the week it was opened in: stepping to another week closes it.
  const [peek, setPeek] = useState<{
    meeting: Occurrence;
    block: HTMLElement;
    firstDay: string;
  } | null>(null);
  const move = useDueMove(workspaceId, weekKey);
  // The day a dragged issue is over, lit so it is plain where it will land.
  const [over, setOver] = useState<string | null>(null);
  const dropProps = (day: Day) =>
    canMove
      ? {
          onDragOver: (event: DragEvent) => {
            if (!carriesDue(event.dataTransfer.types)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            setOver(dateKey(day));
          },
          onDragLeave: () => setOver((now) => (now === dateKey(day) ? null : now)),
          onDrop: (event: DragEvent) => {
            if (!carriesDue(event.dataTransfer.types)) return;
            event.preventDefault();
            setOver(null);
            const id = event.dataTransfer.getData(DUE_TYPE);
            const issue = issues.find((i) => i.id === id);
            if (issue && issue.dueOn !== dateKey(day)) move.mutate({ id, dueOn: dateKey(day) });
          },
        }
      : {};
  const meetingsOn = (day: Day) =>
    meetings.filter((m) => placeOn(day, new Date(m.startsAt), m.durationMinutes, zone));
  const onThisWeek = week.days.some((day) => sameDay(day, today));
  const hours = hourWindow({
    meetings: meetings.map((m) => ({ start: new Date(m.startsAt), minutes: m.durationMinutes })),
    days: week.days,
    now,
    zone,
  });
  const fit = useFitHours(hours.end - hours.start);
  const todayHere = week.days.find((day) => sameDay(day, today));
  const nowAt = todayHere
    ? nowInWindow(nowOn(todayHere, now, zone), windowEdges(todayHere, hours, zone))
    : null;
  const slide = useWeekSlide(week.firstDay, zone);
  const sliding = slide ? `week-slide-${slide}` : '';
  const step =
    'grid h-8 place-items-center rounded-md px-2.5 text-xs font-medium text-muted transition hover:bg-content/5 hover:text-content motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

  return (
    <section aria-label={t('calendar.weekOf', { date: dayLabel(week.days[0]!) })}>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h2
            data-week-start={week.firstDay}
            className="text-2xl font-semibold tracking-tight text-content"
          >
            <WeekPicker
              title={weekTitle(week.days, (start, end) => t('calendar.span', { start, end }))}
              days={week.days}
              today={today}
              onPick={(day) => setAnchor(instantOf({ ...day, hour: 12 }, zone))}
            />
          </h2>
          <p className="mt-0.5 text-xs text-faint">
            {[
              t('calendar.week', { number: isoWeek(week.days[0]!) }),
              plural('calendar.meetings', meetings.length),
              plural('calendar.due', issues.length),
              t('calendar.zone', { zone: zone.replace(/_/g, ' ') }),
            ].join(' · ')}
          </p>
        </div>
        <ShareFreeButton ref={shareButton} freeTime={freeTime} />
        {canSchedule ? (
          <button
            type="button"
            onClick={scheduling.fresh}
            aria-keyshortcuts="M"
            className="h-9 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-contrast shadow-card transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98]"
            title={t('calendar.newMeetingTip')}
          >
            {t('calendar.newMeeting')}
          </button>
        ) : null}
        <div className="inline-flex items-center gap-0.5 rounded-lg border border-line/70 bg-raised p-0.5 shadow-card">
          <button
            type="button"
            className={step}
            aria-label={t('calendar.previous')}
            title={`${t('calendar.previous')} (K)`}
            onClick={() => setAnchor(shiftWeeks(anchor, -1))}
          >
            <Chevron back />
          </button>
          <button
            type="button"
            className={`${step} ${onThisWeek ? 'text-content' : ''}`}
            aria-pressed={onThisWeek}
            title={`${t('calendar.thisWeek')} (T)`}
            onClick={() => setAnchor(new Date())}
          >
            {t('calendar.thisWeek')}
          </button>
          <button
            type="button"
            className={step}
            aria-label={t('calendar.next')}
            title={`${t('calendar.next')} (J)`}
            onClick={() => setAnchor(shiftWeeks(anchor, 1))}
          >
            <Chevron />
          </button>
        </div>
      </div>
      {move.isError ? (
        <p role="alert" className="mb-3 text-sm text-danger-soft">
          {t('calendar.moveFailed', { reason: (move.error as Error).message })}
        </p>
      ) : null}
      {data.isError ? (
        <p role="alert" className="mb-3 text-sm text-muted">
          {t('calendar.unloaded')}
        </p>
      ) : null}

      <FreeTimeBar freeTime={freeTime} days={week.days} today={today} zone={zone} busy={busy} />

      <PhoneList
        workspaceId={workspaceId}
        days={week.days}
        today={today}
        meetingsOn={meetingsOn}
        dueOn={dueOn}
        isOff={isOff}
        awayOn={awayOn}
        datesOn={datesOn}
        sheetsOnDay={sheetsOnDay}
      />

      {/* Wider screens: the grid. */}
      <div className="hidden overflow-hidden rounded-xl border border-line/70 bg-surface shadow-card sm:block">
        <div
          key={`head-${week.firstDay}`}
          className={`grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b border-line/70 bg-raised ${sliding}`}
        >
          <div />
          {week.days.map((day) => (
            <div
              key={dateKey(day)}
              {...dropProps(day)}
              data-due-day={dateKey(day)}
              className={`border-l border-line/60 transition-colors ${
                over === dateKey(day)
                  ? 'bg-accent/15'
                  : sameDay(day, today)
                    ? 'bg-accent/[0.06]'
                    : ''
              }`}
            >
              <DayHeading
                workspaceId={workspaceId}
                day={day}
                today={sameDay(day, today)}
                off={isOff(day)}
                away={awayOn(day)}
                dates={datesOn(day)}
                sheets={sheetsOnDay(day)}
              />
              <DueStrip workspaceId={workspaceId} issues={dueOn(day)} movable={canMove} />
            </div>
          ))}
        </div>
        {/*
          The week's hours fill the screen with no scrolling; only a short
          window that cannot give each hour room scrolls, and only then is it
          reachable by Tab to be scrolled from the keyboard (C9).
        */}
        <section
          ref={fit.ref}
          tabIndex={fit.scrolls ? 0 : undefined}
          aria-label={t('calendar.hours')}
          className={`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft ${fit.scrolls ? 'overflow-y-auto' : 'overflow-hidden'}`}
          style={{ height: fit.boxPx }}
        >
          <div
            key={`days-${week.firstDay}`}
            className={`grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] ${sliding}`}
            style={{ height: fit.gridPx }}
            data-meeting-grid
          >
            <HourRail
              hours={hours}
              hourPx={fit.gridPx / (hours.end - hours.start)}
              now={now}
              nowAt={nowAt}
            />
            {week.days.map((day) => (
              <DayColumn
                key={dateKey(day)}
                day={day}
                zone={zone}
                hours={hours}
                meetings={meetingsOn(day)}
                now={now}
                isToday={sameDay(day, today)}
                dayOff={isOff(day)}
                canCreate={drag.canCreate}
                pending={
                  scheduling.pending && placeOn(day, scheduling.pending.start, 1, zone)
                    ? scheduling.pending
                    : null
                }
                picks={drag.picks}
                onDrafted={drag.onDrafted}
                onOpenMeeting={(meeting, block) =>
                  setPeek((open) =>
                    open?.block === block ? null : { meeting, block, firstDay: week.firstDay },
                  )
                }
              />
            ))}
          </div>
        </section>
        {meetings.length === 0 && data.isSuccess ? (
          <p className="border-t border-line/60 px-4 py-2.5 text-xs text-faint">
            {t('calendar.noMeetings')}
          </p>
        ) : null}
      </div>
      {scheduling.dialog}
      {peek && peek.firstDay === week.firstDay && peek.block.isConnected ? (
        <MeetingPeek
          key={`${peek.meeting.meetingId}-${peek.meeting.week}`}
          workspaceId={workspaceId}
          meeting={peek.meeting}
          anchor={peek.block}
          zone={zone}
          onClose={() => setPeek(null)}
        />
      ) : null}
    </section>
  );
}
