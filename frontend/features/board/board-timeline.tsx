'use client';

import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import { type Avatar as AvatarRef, TIMELINE_GROUPS } from '@robis/shared';
import type { LocalIssue } from '@robis/sync';
import Link from 'next/link';
import { type CSSProperties, type MouseEvent, type ReactNode, useEffect } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { StatusBadge, statusDot, statusLabel } from '../../components/ui/badges.tsx';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useBoxSize } from '../../lib/use-box-size.ts';
import type { Cycle } from '../cycles/use-cycles.ts';
import {
  cycleBands,
  DAY_PX,
  dayOffset,
  GROUP_NAMES,
  ISSUE_DAYS,
  NO_ONE,
  type Placed,
  type Span,
  type TimelineGroup,
  type TimelineRow,
  weekStarts,
  widenSpan,
} from './timeline-layout.ts';

/**
 * The board on a timeline: weeks across, today marked, the board's cycles
 * as bands behind, and each issue with a due day pinned to it, in rows by
 * assignee or status. Issues with no due day are listed below it. The weeks
 * scroll sideways inside their own box, never the page; it opens with
 * today in view. Each issue is a `data-card`, so J and K step through them.
 */

const WEEK_PX = DAY_PX * 7;
/** One lane of issues: a pill and the gap under it. */
const LANE_PX = 34;
const PILL_PX = ISSUE_DAYS * DAY_PX - 6;

const weekLabel = (day: string) =>
  dateFormat({ day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
const dueLabel = (day: string) =>
  dateFormat({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

type Peeking = {
  workspaceId: string;
  peeked: string | null;
  /** A plain click peeks; with a modifier, the issue's page opens. */
  onOpen: (event: MouseEvent, id: string) => void;
};

export function BoardTimeline({
  span: laidOut,
  today,
  rows,
  undated,
  cycles,
  group,
  onGroup,
  avatars,
  ...peeking
}: Peeking & {
  span: Span;
  today: string;
  rows: readonly TimelineRow<LocalIssue>[];
  undated: readonly LocalIssue[];
  cycles: readonly Cycle[];
  group: TimelineGroup;
  onGroup: (next: TimelineGroup) => void;
  avatars: ReadonlyMap<string, AvatarRef>;
}) {
  const [scroller, size] = useBoxSize<HTMLElement>();
  const { t, plural } = useT();
  // At least as wide as its box: the weeks run on to the right edge.
  const span = widenSpan(laidOut, Math.ceil((size?.width ?? 0) / DAY_PX));
  const todayAt = dayOffset(span, today);
  // Opens with today in view, a week of what went before to its left.
  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollLeft = Math.max(0, (todayAt - 7) * DAY_PX);
  }, [scroller, todayAt]);

  const dated = rows.reduce((sum, row) => sum + row.placed.length, 0);
  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-xs text-faint">
          {dated === 0 ? t('timeline.empty') : plural('timeline.count', dated)}
        </p>
        <label className="flex items-center gap-2 text-sm text-muted sm:text-xs">
          <span>{t('table.groupBy')}</span>
          <select
            value={group}
            onChange={(event) => onGroup(event.target.value as TimelineGroup)}
            className="h-11 rounded-full border border-line bg-raised px-3.5 text-sm text-content shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:h-8 sm:px-3 sm:text-xs"
          >
            {TIMELINE_GROUPS.map((option) => (
              <option key={option} value={option}>
                {t(GROUP_NAMES[option])}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section
        ref={scroller}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls sideways is reached by keyboard to scroll it
        tabIndex={0}
        aria-label={t('timeline.label')}
        className="mt-3 overflow-x-auto overscroll-x-contain rounded-xl border border-line/70 bg-raised/60 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <div className="relative pb-3" style={{ width: span.days * DAY_PX }}>
          <Grid span={span} cycles={cycles} todayAt={todayAt} />
          <WeekHeader span={span} cycles={cycles} todayAt={todayAt} />
          {rows.map((row) => (
            <Row key={row.id} row={row} avatars={avatars} {...peeking} />
          ))}
          {rows.length === 0 ? <div className="h-16" /> : null}
        </div>
      </section>

      <Undated issues={undated} avatars={avatars} {...peeking} />
    </section>
  );
}

/** Behind everything: a line at each week, the cycles shaded, and today. */
function Grid({
  span,
  cycles,
  todayAt,
}: {
  span: Span;
  cycles: readonly Cycle[];
  todayAt: number;
}) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {weekStarts(span).map((week, index) => (
        <div
          key={week}
          className="absolute inset-y-0 border-l border-line/50"
          style={{ left: index * WEEK_PX }}
        />
      ))}
      {cycleBands(cycles, span).map((band) => (
        <div
          key={band.id}
          className="absolute inset-y-0 border-x border-accent/20 bg-accent/[0.05]"
          style={{ left: band.from * DAY_PX, width: band.length * DAY_PX }}
        />
      ))}
      {todayAt >= 0 && todayAt < span.days ? (
        <div
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent/80"
          style={{ left: (todayAt + 0.5) * DAY_PX }}
        />
      ) : null}
    </div>
  );
}

/** Today's tag falls over the start of week `index`, where that week's date is written. */
const coversLabel = (todayAt: number, index: number) =>
  todayAt - index * 7 >= 0 && todayAt - index * 7 < 5;

/** The weeks along the top, each by its Monday, today's tag, and the cycles named. */
function WeekHeader({
  span,
  cycles,
  todayAt,
}: {
  span: Span;
  cycles: readonly Cycle[];
  todayAt: number;
}) {
  const bands = cycleBands(cycles, span);
  const { t } = useT();
  return (
    <div className="relative border-b border-line/60">
      <div className="relative h-8">
        {weekStarts(span).map((week, index) =>
          // Today's tag stands in for its week's date where the two would overlap.
          coversLabel(todayAt, index) ? null : (
            <span
              key={week}
              className="absolute top-2 whitespace-nowrap pl-2 text-[0.6875rem] tabular-nums text-faint"
              style={{ left: index * WEEK_PX }}
            >
              {weekLabel(week)}
            </span>
          ),
        )}
        {todayAt >= 0 && todayAt < span.days ? (
          <span
            className="absolute top-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[0.625rem] font-medium text-accent-contrast"
            style={{ left: (todayAt + 0.5) * DAY_PX }}
          >
            {t('time.today')}
          </span>
        ) : null}
      </div>
      {bands.length > 0 ? (
        <div className="relative h-7">
          {bands.map((band) => (
            <span
              key={band.id}
              title={band.name}
              className="absolute top-0.5 truncate rounded bg-accent/15 px-2 py-0.5 text-[0.6875rem] font-medium text-accent-soft"
              style={{ left: band.from * DAY_PX + 1, width: band.length * DAY_PX - 2 }}
            >
              {band.name}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A group's name, held at the left edge as the weeks scroll under it, then its lanes. */
function Row({
  row,
  avatars,
  ...peeking
}: Peeking & { row: TimelineRow<LocalIssue>; avatars: ReadonlyMap<string, AvatarRef> }) {
  return (
    <div className="relative border-b border-line/40 last:border-b-0">
      <div className="sticky left-0 flex w-max items-center gap-2 px-3 pb-1 pt-3 text-xs">
        <RowName row={row} avatars={avatars} />
        <span className="tabular-nums text-faint">{row.placed.length}</span>
      </div>
      <ul className="relative" style={{ height: row.lanes * LANE_PX + 4 }}>
        {row.placed.map((item) => (
          <li
            key={item.issue.id}
            className="absolute"
            style={{ left: item.day * DAY_PX, top: item.lane * LANE_PX }}
          >
            <Pill item={item} {...peeking} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function RowName({
  row,
  avatars,
}: {
  row: TimelineRow<LocalIssue>;
  avatars: ReadonlyMap<string, AvatarRef>;
}) {
  const { t, locale } = useT();
  if (row.status) {
    return (
      <span className="flex items-center gap-2 font-medium text-content">
        <span className={`h-2 w-2 rounded-full ${statusDot(row.status)}`} aria-hidden="true" />
        {statusLabel(row.status, locale)}
      </span>
    );
  }
  if (row.id === NO_ONE) return <span className="font-medium text-muted">{t('table.noOne')}</span>;
  const name = row.name ?? t('table.someone');
  return (
    <span className="flex items-center gap-2 font-medium text-content">
      <Avatar name={name} seed={row.id} avatar={avatars.get(row.id) ?? null} size="sm" />
      {name}
    </span>
  );
}

/** An issue on its due day: the dot sits in that day's column, its key and title after. */
function Pill({ item, workspaceId, peeked, onOpen }: Peeking & { item: Placed<LocalIssue> }) {
  const { issue, outside } = item;
  const due = issue.dueOn as string;
  const { t, locale } = useT();
  const Edge = outside === 'before' ? CaretLeftIcon : outside === 'after' ? CaretRightIcon : null;
  const body: ReactNode = (
    <>
      <span className="flex w-4 shrink-0 justify-center" aria-hidden="true">
        {Edge ? (
          <Edge size={12} className="text-faint" />
        ) : (
          <span className={`h-2 w-2 rounded-full ring-2 ring-surface ${statusDot(issue.status)}`} />
        )}
      </span>
      <span className="shrink-0 font-mono text-[0.625rem] text-faint">{issue.key}</span>
      <span className="truncate text-content">{issue.title}</span>
    </>
  );
  const style: CSSProperties = { width: PILL_PX };
  const className =
    'flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface pr-2 text-xs shadow-sm outline-none transition-colors duration-[var(--micro)] hover:border-accent/50 focus-visible:ring-2 focus-visible:ring-accent-soft aria-[current=true]:border-accent/70';
  const title = t('timeline.pill', {
    key: issue.key,
    title: issue.title,
    day: dueLabel(due),
    status: statusLabel(issue.status, locale),
  });
  if (issue.pending) {
    return (
      <span data-card={issue.id} tabIndex={-1} title={title} className={className} style={style}>
        {body}
      </span>
    );
  }
  return (
    <Link
      data-card={issue.id}
      href={`/workspaces/${workspaceId}/issues/${issue.id}`}
      onClick={(event) => onOpen(event, issue.id)}
      aria-current={peeked === issue.id || undefined}
      aria-label={title}
      title={title}
      className={className}
      style={style}
    >
      {body}
    </Link>
  );
}

/** Below the weeks: the issues with no due day, so none goes missing from the view. */
function Undated({
  issues,
  avatars,
  workspaceId,
  peeked,
  onOpen,
}: Peeking & { issues: readonly LocalIssue[]; avatars: ReadonlyMap<string, AvatarRef> }) {
  const { t } = useT();
  if (issues.length === 0) return null;
  return (
    <section className="mt-6" aria-labelledby="timeline-no-date">
      <h2 id="timeline-no-date" className="flex items-center gap-2 text-sm font-semibold">
        {t('timeline.noDate')}
        <span className="text-xs font-normal tabular-nums text-faint">{issues.length}</span>
      </h2>
      <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {issues.map((issue) => {
          const name = issue.assigneeName;
          const body = (
            <>
              <span className="shrink-0 font-mono text-[0.625rem] text-faint">{issue.key}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-content">{issue.title}</span>
              <StatusBadge status={issue.status} />
              {name ? (
                <span title={name} className="shrink-0">
                  <Avatar
                    name={name}
                    seed={issue.assigneeId ?? undefined}
                    avatar={issue.assigneeId ? (avatars.get(issue.assigneeId) ?? null) : null}
                    size="sm"
                  />
                  <span className="sr-only">{t('board.assignedTo', { name })}</span>
                </span>
              ) : null}
            </>
          );
          const row =
            'flex min-h-11 items-center gap-2.5 rounded-md border border-line bg-raised px-3 py-2 outline-none transition-colors duration-[var(--micro)] hover:border-accent/40 focus-visible:ring-2 focus-visible:ring-accent-soft aria-[current=true]:border-accent/70';
          return (
            <li key={issue.id}>
              {issue.pending ? (
                <span data-card={issue.id} tabIndex={-1} className={row}>
                  {body}
                </span>
              ) : (
                <Link
                  data-card={issue.id}
                  href={`/workspaces/${workspaceId}/issues/${issue.id}`}
                  onClick={(event) => onOpen(event, issue.id)}
                  aria-current={peeked === issue.id || undefined}
                  className={row}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
