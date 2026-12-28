'use client';

import type { contracts, ResponseOf } from '@robis/shared';
import Link from 'next/link';
import { type KeyboardEvent, useState } from 'react';
import { formatClock, formatHour } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TINT_CLASSES, tintOf } from '../../lib/tints.ts';
import { useHydrated } from '../../lib/use-hydrated.ts';
import { spanWords } from './create-drag.ts';
import { DUE_TYPE } from './due-drag.ts';
import type { Slot } from './free-time.ts';
import {
  clipToWindow,
  type Edges,
  type HourWindow,
  hoursCoveredByNow,
  intoWindow,
  nowInWindow,
  outOfWindow,
  windowEdges,
} from './hour-window.ts';
import { meetingAfter, meetingStepOf } from './meeting-keys.ts';
import { type Span, useCreateDrag } from './use-create-drag.ts';
import { type Day, dateKey, hourAt, isWeekend, lanes, nowOn, placeOn } from './week-model.ts';

/**
 * The pieces of the week grid: a day's column of meetings with the line for
 * now, the issues due along the top, and the hours down the side. Each
 * meeting keeps one colour week after week, so a repeat is recognised at a
 * glance.
 */

type Week = ResponseOf<(typeof contracts)['calendar.week']>;
export type Occurrence = Week['meetings'][number];
export type DueIssue = Week['issues'][number];

/** The hours inside a window, past its first: where the lines and labels go. */
const hoursWithin = ({ start, end }: HourWindow) =>
  Array.from({ length: Math.max(0, end - start - 1) }, (_, i) => start + 1 + i);

/** Issues shown on a day before the rest fold under "+N more". */
const DUE_SHOWN = 2;

/** A time of day in the viewer's locale. */
export const time = { format: formatClock };

/**
 * A meeting's tint, from its id, so the same meeting is the same colour
 * every week: a solid block in the grid with its words in the tint's ink.
 */
const toneOf = (meeting: Occurrence) => TINT_CLASSES[tintOf(meeting.meetingId)];

/**
 * The same tint as a small square beside a meeting's name, where it is
 * listed rather than drawn: the block it stands for, with a hairline so a
 * deep tint still shows on a dark panel.
 */
export const meetingSwatch = (meeting: Occurrence) =>
  `rounded-[3px] ring-1 ring-inset ring-content/20 ${toneOf(meeting).block}`;

/**
 * Not invited reads quieter: stripes of the page over the block, which
 * only ever move the block away from its ink, so the words keep their
 * contrast (fading the whole block took light-theme text under 4.5:1).
 * Still to answer reads dashed.
 */
function standing(meeting: Occurrence): string {
  if (meeting.myResponse === null)
    return 'bg-[image:repeating-linear-gradient(135deg,rgb(var(--surface)/0.45)_0_4px,transparent_4px_9px)]';
  if (meeting.myResponse === 'pending') return 'outline-dashed outline-1 outline-line';
  return '';
}

/** The same standing in words, for a screen reader: it cannot see stripes or dashes. */
function standingWords(meeting: Occurrence): 'calendar.notInvited' | 'calendar.toAnswer' | null {
  if (meeting.myResponse === null) return 'calendar.notInvited';
  if (meeting.myResponse === 'pending') return 'calendar.toAnswer';
  return null;
}

/**
 * From a focused meeting, an arrow moves focus to the meeting above or
 * below it that day, or on the nearest day beside it with one. Read from
 * the blocks the grid drew, so it follows what is on screen.
 */
function stepToMeeting(event: KeyboardEvent<HTMLElement>) {
  const step = meetingStepOf(event);
  const grid = event.currentTarget.closest('[data-meeting-grid]');
  if (!step || !grid) return;
  const blocks = [...grid.querySelectorAll<HTMLElement>('[data-meeting]')];
  const to = meetingAfter(
    blocks.map((block) => ({
      day: block.dataset.meetingDay ?? '',
      top: Number(block.dataset.meetingTop),
    })),
    blocks.indexOf(event.currentTarget),
    step,
  );
  if (to === null) return;
  event.preventDefault();
  blocks[to]?.focus();
}

function MeetingBlock({
  meeting,
  day,
  at,
  lane,
  onOpen,
}: {
  meeting: Occurrence;
  /** Its day as YYYY-MM-DD, with `at`, for the arrow keys (meeting-keys.ts). */
  day: string;
  at: { top: number; height: number };
  lane: { lane: number; lanes: number };
  /** Opens its card, beside the block. */
  onOpen?: (meeting: Occurrence, block: HTMLElement) => void;
}) {
  const { t } = useT();
  const tone = toneOf(meeting);
  const short = at.height * 24 < 0.75;
  const ends = new Date(new Date(meeting.startsAt).getTime() + meeting.durationMinutes * 60_000);
  const said = standingWords(meeting);
  return (
    <button
      type="button"
      data-meeting
      data-meeting-day={day}
      data-meeting-top={at.top}
      onClick={(event) => onOpen?.(meeting, event.currentTarget)}
      onKeyDown={stepToMeeting}
      title={`${meeting.title}, ${t('calendar.span', { start: time.format(new Date(meeting.startsAt)), end: time.format(ends) })}`}
      className={`absolute cursor-pointer overflow-hidden rounded-md px-2 py-1 text-left text-[0.6875rem] leading-tight shadow-card ring-1 ring-line/50 transition hover:z-10 hover:shadow-pop focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${tone.block} ${tone.ink} ${standing(meeting)}`}
      style={{
        top: `calc(${at.top * 100}% + 1px)`,
        height: `max(calc(${at.height * 100}% - 2px), 1.25rem)`,
        left: `calc(${(lane.lane / lane.lanes) * 100}% + 2px)`,
        width: `calc(${100 / lane.lanes}% - 4px)`,
      }}
    >
      <span className="block truncate font-semibold">{meeting.title}</span>
      {short ? null : (
        <span className="block truncate tabular-nums">
          {t('calendar.span', {
            start: time.format(new Date(meeting.startsAt)),
            end: time.format(ends),
          })}
        </span>
      )}
      {said ? <span className="sr-only">, {t(said)}</span> : null}
    </button>
  );
}

/**
 * The meeting being drawn, or waiting to be named: a dashed block with
 * its times and length, so it is plain what a release will make.
 */
function DraftBlock({
  day,
  zone,
  span,
  edges,
}: {
  day: Day;
  zone: string;
  span: Span;
  edges: Edges;
}) {
  const { t } = useT();
  const at = clipToWindow(placeOn(day, span.start, span.minutes, zone), edges);
  if (!at) return null;
  const ends = new Date(span.start.getTime() + span.minutes * 60_000);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0.5 z-10 overflow-hidden rounded-md border border-dashed border-accent-soft bg-accent/15 px-2 py-1 text-[0.6875rem] leading-tight text-content shadow-pop"
      style={{ top: `${at.top * 100}%`, height: `max(${at.height * 100}%, 1.25rem)` }}
    >
      <p className="truncate font-medium tabular-nums">
        {t('calendar.span', { start: time.format(span.start), end: time.format(ends) })}
      </p>
      <p className="truncate tabular-nums text-muted">{spanWords(span.minutes)}</p>
    </div>
  );
}

/**
 * Time picked to share as free: outlined in lime, its times inside when
 * there is room. Hidden from a screen reader, which hears the picks listed
 * in the Share free time bar instead.
 */
function PickBlock({
  day,
  zone,
  slot,
  edges,
}: {
  day: Day;
  zone: string;
  slot: Slot;
  edges: Edges;
}) {
  const { t } = useT();
  const minutes = (slot.end - slot.start) / 60_000;
  const at = clipToWindow(placeOn(day, new Date(slot.start), minutes, zone), edges);
  if (!at) return null;
  return (
    <div
      aria-hidden="true"
      data-free-pick
      className="pointer-events-none absolute inset-x-1 z-[6] overflow-hidden rounded-md border-2 border-accent-soft bg-tint-lime/30 px-1.5 py-0.5 text-[0.625rem] leading-tight text-content"
      style={{ top: `${at.top * 100}%`, height: `max(${at.height * 100}%, 0.75rem)` }}
    >
      {at.height * 24 < 0.75 ? null : (
        <span className="block truncate font-medium tabular-nums">
          {t('calendar.span', {
            start: time.format(new Date(slot.start)),
            end: time.format(new Date(slot.end)),
          })}
        </span>
      )}
    </div>
  );
}

/** A faint line and time under a resting mouse: where a press would start. */
function HoverHint({ day, zone, at, edges }: { day: Day; zone: string; at: Date; edges: Edges }) {
  const place = clipToWindow(placeOn(day, at, 15, zone), edges);
  if (!place) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 z-[5] border-t border-accent-soft/50"
      style={{ top: `${place.top * 100}%` }}
    >
      <span className="absolute left-1 top-0.5 rounded bg-raised/90 px-1 text-[0.625rem] tabular-nums text-muted shadow-card">
        {time.format(at)}
      </span>
    </div>
  );
}

export function DayColumn({
  day,
  zone,
  hours,
  meetings,
  now,
  isToday,
  dayOff = false,
  canCreate = false,
  pending = null,
  picks = [],
  onDrafted,
  onOpenMeeting,
}: {
  day: Day;
  zone: string;
  /** The hours the grid shows this week. */
  hours: HourWindow;
  meetings: Occurrence[];
  now: Date;
  isToday: boolean;
  /** One of the workspace's days off, shaded as a weekend is. */
  dayOff?: boolean;
  /** Whether pressing on empty time draws a new meeting. */
  canCreate?: boolean;
  /** A drawn meeting waiting to be named in the dialog, kept in view meanwhile. */
  pending?: Span | null;
  /** Time picked to share as free, while Share free time is on. */
  picks?: readonly Slot[];
  onDrafted?: (span: Span) => void;
  onOpenMeeting?: (meeting: Occurrence, block: HTMLElement) => void;
}) {
  const edges = windowEdges(day, hours, zone);
  const create = useCreateDrag({
    day,
    zone,
    enabled: canCreate && onDrafted !== undefined,
    onDrafted: (span) => onDrafted?.(span),
    toDay: (fraction) => outOfWindow(fraction, edges),
  });
  const draft = create.live ?? pending;
  const placed = meetings
    .map((meeting) => ({
      meeting,
      at: clipToWindow(
        placeOn(day, new Date(meeting.startsAt), meeting.durationMinutes, zone),
        edges,
      ),
    }))
    .filter(
      (item): item is { meeting: Occurrence; at: { top: number; height: number } } =>
        item.at !== null,
    );
  const laid = lanes(placed.map(({ at }) => ({ start: at.top, end: at.top + at.height })));
  const nowAt = nowInWindow(isToday ? nowOn(day, now, zone) : null, edges);
  const shade = isToday ? 'bg-accent/[0.04]' : isWeekend(day) || dayOff ? 'bg-raised/50' : '';
  return (
    // A mouse enhancement: the New meeting button makes the same from the keyboard.
    <div
      className={`relative h-full border-l border-line/60 ${shade} ${canCreate ? 'cursor-crosshair' : ''}`}
      {...create.handlers}
    >
      {hoursWithin(hours).map((hour) => (
        <div
          key={hour}
          className={`absolute inset-x-0 border-t ${hour % 6 === 0 ? 'border-line/70' : 'border-line/30'}`}
          style={{ top: `${intoWindow(hourAt(day, hour, zone), edges) * 100}%` }}
        />
      ))}
      {placed.map(({ meeting, at }, i) => (
        <MeetingBlock
          key={`${meeting.meetingId}-${meeting.week}`}
          meeting={meeting}
          day={dateKey(day)}
          at={at}
          lane={laid[i]!}
          onOpen={onOpenMeeting}
        />
      ))}
      {/* Over the meetings (z-10) but under the frosted top bar (z-15) the page scrolls beneath. */}
      {nowAt === null ? null : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-[11] border-t-2 border-rose-500"
          style={{ top: `${nowAt * 100}%` }}
        >
          <span className="absolute -left-[5px] -top-[6px] h-2.5 w-2.5 rounded-full bg-rose-500" />
        </div>
      )}
      {picks.map((slot) => (
        <PickBlock
          key={`${slot.start}-${slot.end}`}
          day={day}
          zone={zone}
          slot={slot}
          edges={edges}
        />
      ))}
      {draft ? <DraftBlock day={day} zone={zone} span={draft} edges={edges} /> : null}
      {create.hoverAt ? (
        <HoverHint day={day} zone={zone} at={create.hoverAt} edges={edges} />
      ) : null}
    </div>
  );
}

/**
 * The hours down the grid's side. Today, the time now sits here too, level
 * with its line, in place of the hour it would cover; on the grid it would
 * cover a meeting instead.
 */
export function HourRail({
  hours,
  hourPx,
  now,
  nowAt,
}: {
  hours: HourWindow;
  /** How tall an hour is drawn, so the time now moves aside only the labels it would touch. */
  hourPx: number;
  now: Date;
  /** Where now is in the window, or null when it is not shown this week. */
  nowAt: number | null;
}) {
  // The server tells the time in its own zone: the time waits for the page.
  const hydrated = useHydrated();
  const length = hours.end - hours.start;
  const shownAt = hydrated ? nowAt : null;
  const covered = shownAt === null ? [] : hoursCoveredByNow(hours, shownAt, hourPx);
  return (
    <div className="relative h-full" aria-hidden="true">
      {shownAt === null ? null : (
        <span
          className="absolute right-0 z-10 -translate-y-1/2 whitespace-nowrap rounded bg-rose-600 px-1 text-[0.625rem] font-semibold leading-4 tabular-nums text-danger-contrast"
          style={{ top: `${shownAt * 100}%` }}
        >
          {time.format(now)}
        </span>
      )}
      {hoursWithin(hours)
        .filter((hour) => !covered.includes(hour))
        .map((hour) => (
          <span
            key={hour}
            className="absolute right-2 -translate-y-1/2 whitespace-nowrap text-[0.625rem] tabular-nums text-faint"
            style={{ top: `${((hour - hours.start) / length) * 100}%` }}
            // Said by the reader's clock, which the server may not share.
            suppressHydrationWarning
          >
            {formatHour(hour)}
          </span>
        ))}
    </div>
  );
}

export function DueStrip({
  workspaceId,
  issues,
  movable = false,
}: {
  workspaceId: string;
  issues: DueIssue[];
  /** Whether each can be dragged to another day, for whoever may change issues. */
  movable?: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  if (issues.length === 0) return <div className="min-h-6" />;
  const folded = open ? 0 : Math.max(0, issues.length - DUE_SHOWN);
  const shown = folded > 0 ? issues.slice(0, DUE_SHOWN) : issues;
  return (
    <ul className="space-y-1 px-1.5 pb-1.5">
      {shown.map((issue) => (
        <li
          key={issue.id}
          draggable={movable}
          onDragStart={(event) => {
            event.dataTransfer.setData(DUE_TYPE, issue.id);
            event.dataTransfer.effectAllowed = 'move';
          }}
          className={movable ? 'cursor-grab active:cursor-grabbing' : undefined}
        >
          <Link
            href={`/workspaces/${workspaceId}/issues/${issue.id}`}
            className={`flex items-center gap-1 truncate rounded-md bg-surface px-1.5 py-0.5 text-[0.6875rem] text-content ring-1 ring-line transition hover:ring-accent-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${issue.status === 'DONE' ? 'line-through opacity-60' : ''}`}
          >
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            <span className="font-mono text-faint">{issue.key}</span>
            <span className="truncate">{issue.title}</span>
          </Link>
        </li>
      ))}
      {issues.length > DUE_SHOWN ? (
        <li>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((now) => !now)}
            className="w-full rounded-md px-1.5 py-0.5 text-left text-[0.6875rem] text-muted transition hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {open ? t('calendar.dueFewer') : t('calendar.dueMore', { count: folded })}
          </button>
        </li>
      ) : null}
    </ul>
  );
}
