'use client';

import type { contracts, ResponseOf } from '@robis/shared';
import Link from 'next/link';
import { formatClock } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { spanWords } from './create-drag.ts';
import { DUE_TYPE } from './due-drag.ts';
import { type Span, useCreateDrag } from './use-create-drag.ts';
import { type Day, hourAt, isWeekend, lanes, nowOn, placeOn, toneIndex } from './week-model.ts';

/**
 * The pieces of the week grid: a day's column of meetings with the line for
 * now, the issues due along the top, and the hours down the side. Each
 * meeting keeps one colour week after week, so a repeat is recognised at a
 * glance.
 */

type Week = ResponseOf<(typeof contracts)['calendar.week']>;
export type Occurrence = Week['meetings'][number];
export type DueIssue = Week['issues'][number];

/** The grid's height for a whole day, in pixels: an hour is 48. */
const HOUR_PX = 48;
export const DAY_PX = 24 * HOUR_PX;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** A time of day in the viewer's locale. */
export const time = { format: formatClock };

/** Meeting colours: a bar on the left and a wash behind, readable on every theme. */
const TONES = [
  { bar: 'bg-sky-400', wash: 'bg-sky-500/15', dot: 'bg-sky-400' },
  { bar: 'bg-emerald-400', wash: 'bg-emerald-500/15', dot: 'bg-emerald-400' },
  { bar: 'bg-amber-400', wash: 'bg-amber-500/15', dot: 'bg-amber-400' },
  { bar: 'bg-rose-400', wash: 'bg-rose-500/15', dot: 'bg-rose-400' },
  { bar: 'bg-violet-400', wash: 'bg-violet-500/15', dot: 'bg-violet-400' },
] as const;

export const toneOf = (meeting: Occurrence) => TONES[toneIndex(meeting.meetingId, TONES.length)]!;

/** Not invited reads quieter; still to answer reads dashed. */
function standing(meeting: Occurrence): string {
  if (meeting.myResponse === null) return 'opacity-70';
  if (meeting.myResponse === 'pending') return 'outline-dashed outline-1 outline-line';
  return '';
}

function MeetingBlock({
  meeting,
  at,
  lane,
  onOpen,
}: {
  meeting: Occurrence;
  at: { top: number; height: number };
  lane: { lane: number; lanes: number };
  /** Opens its card, beside the block. */
  onOpen?: (meeting: Occurrence, block: HTMLElement) => void;
}) {
  const { t } = useT();
  const tone = toneOf(meeting);
  const short = at.height * 24 < 0.75;
  const ends = new Date(new Date(meeting.startsAt).getTime() + meeting.durationMinutes * 60_000);
  return (
    <button
      type="button"
      data-meeting
      onClick={(event) => onOpen?.(meeting, event.currentTarget)}
      title={`${meeting.title}, ${t('calendar.span', { start: time.format(new Date(meeting.startsAt)), end: time.format(ends) })}`}
      className={`absolute cursor-pointer overflow-hidden rounded-md pl-2.5 pr-1.5 py-1 text-left text-[11px] leading-tight text-content shadow-card ring-1 ring-line/50 transition hover:z-10 hover:shadow-pop focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${tone.wash} ${standing(meeting)}`}
      style={{
        top: `calc(${at.top * 100}% + 1px)`,
        height: `max(calc(${at.height * 100}% - 2px), 1.25rem)`,
        left: `calc(${(lane.lane / lane.lanes) * 100}% + 2px)`,
        width: `calc(${100 / lane.lanes}% - 4px)`,
      }}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-1 left-1 w-[3px] rounded-full ${tone.bar}`}
      />
      <span className="block truncate font-medium">{meeting.title}</span>
      {short ? null : (
        <span className="block truncate tabular-nums text-muted">
          {t('calendar.span', {
            start: time.format(new Date(meeting.startsAt)),
            end: time.format(ends),
          })}
        </span>
      )}
    </button>
  );
}

/**
 * The meeting being drawn, or waiting to be named: a dashed block with
 * its times and length, so it is plain what a release will make.
 */
function DraftBlock({ day, zone, span }: { day: Day; zone: string; span: Span }) {
  const { t } = useT();
  const at = placeOn(day, span.start, span.minutes, zone);
  if (!at) return null;
  const ends = new Date(span.start.getTime() + span.minutes * 60_000);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0.5 z-10 overflow-hidden rounded-md border border-dashed border-accent-soft bg-accent/15 px-2 py-1 text-[11px] leading-tight text-content shadow-pop"
      style={{ top: `${at.top * 100}%`, height: `max(${at.height * 100}%, 1.25rem)` }}
    >
      <p className="truncate font-medium tabular-nums">
        {t('calendar.span', { start: time.format(span.start), end: time.format(ends) })}
      </p>
      <p className="truncate tabular-nums text-muted">{spanWords(span.minutes)}</p>
    </div>
  );
}

/** A faint line and time under a resting mouse: where a press would start. */
function HoverHint({ day, zone, at }: { day: Day; zone: string; at: Date }) {
  const place = placeOn(day, at, 15, zone);
  if (!place) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 z-[5] border-t border-accent-soft/50"
      style={{ top: `${place.top * 100}%` }}
    >
      <span className="absolute left-1 top-0.5 rounded bg-raised/90 px-1 text-[10px] tabular-nums text-muted shadow-card">
        {time.format(at)}
      </span>
    </div>
  );
}

export function DayColumn({
  day,
  zone,
  meetings,
  now,
  isToday,
  canCreate = false,
  pending = null,
  onDrafted,
  onOpenMeeting,
}: {
  day: Day;
  zone: string;
  meetings: Occurrence[];
  now: Date;
  isToday: boolean;
  /** Whether pressing on empty time draws a new meeting. */
  canCreate?: boolean;
  /** A drawn meeting waiting to be named in the dialog, kept in view meanwhile. */
  pending?: Span | null;
  onDrafted?: (span: Span) => void;
  onOpenMeeting?: (meeting: Occurrence, block: HTMLElement) => void;
}) {
  const create = useCreateDrag({
    day,
    zone,
    enabled: canCreate && onDrafted !== undefined,
    onDrafted: (span) => onDrafted?.(span),
  });
  const draft = create.live ?? pending;
  const placed = meetings
    .map((meeting) => ({
      meeting,
      at: placeOn(day, new Date(meeting.startsAt), meeting.durationMinutes, zone),
    }))
    .filter(
      (item): item is { meeting: Occurrence; at: { top: number; height: number } } =>
        item.at !== null,
    );
  const laid = lanes(placed.map(({ at }) => ({ start: at.top, end: at.top + at.height })));
  const nowAt = isToday ? nowOn(day, now, zone) : null;
  const shade = isToday ? 'bg-accent/[0.04]' : isWeekend(day) ? 'bg-raised/50' : '';
  return (
    // A mouse enhancement: the New meeting button makes the same from the keyboard.
    <div
      className={`relative border-l border-line/60 ${shade} ${canCreate ? 'cursor-crosshair' : ''}`}
      style={{ height: DAY_PX }}
      {...create.handlers}
    >
      {HOURS.map((hour) => (
        <div
          key={hour}
          className={`absolute inset-x-0 border-t ${hour % 6 === 0 ? 'border-line/70' : 'border-line/30'}`}
          style={{ top: `${hourAt(day, hour, zone) * 100}%` }}
        />
      ))}
      {placed.map(({ meeting, at }, i) => (
        <MeetingBlock
          key={`${meeting.meetingId}-${meeting.week}`}
          meeting={meeting}
          at={at}
          lane={laid[i]!}
          onOpen={onOpenMeeting}
        />
      ))}
      {nowAt === null ? null : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-rose-500"
          style={{ top: `${nowAt * 100}%` }}
        >
          <span className="absolute -left-[5px] -top-[6px] h-2.5 w-2.5 rounded-full bg-rose-500" />
          <span className="absolute right-1 -top-[9px] rounded bg-surface px-1 text-[10px] font-semibold leading-4 tabular-nums text-rose-300 ring-1 ring-rose-500/50">
            {time.format(now)}
          </span>
        </div>
      )}
      {draft ? <DraftBlock day={day} zone={zone} span={draft} /> : null}
      {create.hoverAt ? <HoverHint day={day} zone={zone} at={create.hoverAt} /> : null}
    </div>
  );
}

export function HourRail() {
  return (
    <div className="relative" style={{ height: DAY_PX }} aria-hidden="true">
      {HOURS.slice(1).map((hour) => (
        <span
          key={hour}
          className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-faint"
          style={{ top: `${(hour / 24) * 100}%` }}
        >
          {String(hour).padStart(2, '0')}:00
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
  if (issues.length === 0) return <div className="min-h-6" />;
  return (
    <ul className="space-y-1 px-1.5 pb-1.5">
      {issues.map((issue) => (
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
            className={`flex items-center gap-1 truncate rounded-md bg-surface px-1.5 py-0.5 text-[11px] text-content ring-1 ring-line transition hover:ring-accent-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${issue.status === 'DONE' ? 'line-through opacity-60' : ''}`}
          >
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            <span className="font-mono text-faint">{issue.key}</span>
            <span className="truncate">{issue.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
