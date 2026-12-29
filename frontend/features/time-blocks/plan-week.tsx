'use client';

import { type BlockSpan, contracts, durationText, firstClash } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { accountHref } from '../../lib/account-sections.ts';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { may } from '../../lib/permissions.ts';
import { useMinute } from '../../lib/use-minute.ts';
import { useTimeZone } from '../../lib/use-time-zone.ts';
import { TIME_OFF_KEY } from '../account/time-off-setting.tsx';
import {
  type Day,
  dateKey,
  dayLabel,
  shiftWeeks,
  wallToday,
  weekOf,
  weekTitle,
} from '../calendar/week-model.ts';
import { useWorkspaceDaysOff } from '../work-days/use-days-off.ts';
import { useWorkspaceRole } from '../workspace/page-frame.tsx';
import { IssueList, type MyIssue } from './issue-list.tsx';
import type { BlockActions } from './plan-block.tsx';
import type { PlanDrag } from './plan-column.tsx';
import { PlanGrid } from './plan-grid.tsx';
import { DaySwitcher, HoursPicker, WeekSteps } from './plan-header.tsx';
import { dayMark, minuteOfDay, pickedSpan, windowSpan } from './plan-model.ts';
import { type Pick, PlanPicker } from './plan-picker.tsx';
import { TimerBar } from './timer-bar.tsx';
import { useBlockTimer, usePlanHours } from './use-kept.ts';
import { type PlanBlock, type PlanProblem, spanOfBlock, usePlan } from './use-plan.ts';

/**
 * Plan my week: your open issues down the side, the week across, and the
 * time you plan for each as blocks you drag on, move, stretch and remove.
 * Yours alone. Days off and days you are away are greyed. A block can
 * start a timer that logs its time on the issue when stopped. On a phone,
 * one day at a time, and Plan instead of dragging.
 */

const QUARTER_MS = 15 * 60_000;
const NO_DAYS: readonly string[] = [];

const PROBLEM_WORDS: Record<PlanProblem, MessageKey> = {
  overlap: 'myPlan.problem.overlap',
  week_full: 'myPlan.problem.weekFull',
  gone: 'myPlan.problem.gone',
  failed: 'myPlan.problem.failed',
};

type Picking = { issueId: string; heading: string; blockId?: string; initial: Pick };

/** Minutes planned in the week, per issue. */
function plannedByIssue(blocks: readonly PlanBlock[]): Map<string, number> {
  const minutes = new Map<string, number>();
  for (const block of blocks) {
    const span = spanOfBlock(block);
    const length = Math.round((span.end - span.start) / 60_000);
    minutes.set(block.issueId, (minutes.get(block.issueId) ?? 0) + length);
  }
  return minutes;
}

/** What just happened, or went wrong, said politely to a screen reader. */
function PlanNotices({
  logged,
  problem,
  loadFailed,
}: {
  logged: { issueKey: string; minutes: number } | null;
  problem: PlanProblem | null;
  loadFailed: boolean;
}) {
  const { t } = useT();
  return (
    <div aria-live="polite" className="text-sm">
      {logged ? (
        <p className="text-muted">
          {t('myPlan.timerLogged', { key: logged.issueKey, time: durationText(logged.minutes) })}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="text-danger-soft">
          {t(PROBLEM_WORDS[problem])}
        </p>
      ) : null}
      {loadFailed ? <p className="text-muted">{t('myPlan.loadFailed')}</p> : null}
    </div>
  );
}

export function PlanWeek({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const router = useRouter();
  const zone = useTimeZone();
  const { role } = useWorkspaceRole();
  const minute = useMinute();
  const now = minute ?? new Date();
  const [anchor, setAnchor] = useState(() => new Date());
  const week = useMemo(() => weekOf(anchor, zone), [anchor, zone]);
  const [hours, setHours] = usePlanHours();
  const plan = usePlan(workspaceId, week);
  const daysOff = useWorkspaceDaysOff(workspaceId);
  const timeOff = useQuery({
    queryKey: TIME_OFF_KEY,
    queryFn: () => call(contracts['timeOff.get']),
  });
  const [timer, setTimer] = useBlockTimer(workspaceId);
  const [drag, setDrag] = useState<PlanDrag | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [logged, setLogged] = useState<{ issueKey: string; minutes: number } | null>(null);
  const todayKey = dateKey(wallToday(now, zone));
  const todayIndex = week.days.findIndex((day) => dateKey(day) === todayKey);
  const [selected, setSelected] = useState(0);

  // A new week opens on today when today is in it, otherwise on its Monday.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new week moves the day picked
  useEffect(() => setSelected(Math.max(0, todayIndex)), [week.firstDay]);

  const blocks = plan.blocks ?? [];
  const spans = blocks.map(spanOfBlock);
  const canLog = may(role, 'editIssue');
  const dayNames = week.days.map(dayLabel);

  const place = (issueId: string, span: BlockSpan, movingId?: string) => {
    if (firstClash(spans, span, movingId)) {
      plan.setProblem('overlap');
      return;
    }
    if (movingId) plan.move(movingId, span);
    else plan.create(issueId, span);
  };

  const pickFor = (day: Day, at: number | null, minutes: number): Pick => {
    const win = windowSpan(day, hours, zone);
    // A block keeps its own time; a new one starts at the next quarter hour, inside the hours shown.
    const next = Math.max(win.start, Math.ceil(now.getTime() / QUARTER_MS) * QUARTER_MS);
    const inside = at ?? (next < win.end ? next : win.start);
    return {
      dayIndex: week.days.indexOf(day),
      minute: minuteOfDay(inside, zone),
      minutes,
    };
  };

  const openPicker = (issue: MyIssue) =>
    setPicking({
      issueId: issue.id,
      heading: t('myPlan.pickHeading', { key: issue.key, title: issue.title }),
      initial: pickFor(week.days[Math.max(0, selected)]!, null, 60),
    });

  const actions: BlockActions = {
    onChange: (blockId, span) => {
      const block = blocks.find((each) => each.id === blockId);
      if (block) place(block.issueId, span, blockId);
    },
    onRemove: plan.remove,
    onEdit: (block) => {
      const span = spanOfBlock(block);
      const startDay = dateKey(wallToday(new Date(span.start), zone));
      const day = week.days.find((each) => dateKey(each) === startDay);
      setPicking({
        issueId: block.issueId,
        blockId: block.id,
        heading: t('myPlan.pickHeading', { key: block.issueKey, title: block.issueTitle }),
        initial: pickFor(
          day ?? week.days[0]!,
          span.start,
          Math.round((span.end - span.start) / 60_000),
        ),
      });
    },
    onOpen: (block) => router.push(`/workspaces/${workspaceId}/issues/${block.issueId}`),
    onStartTimer:
      canLog && !timer
        ? (block) => {
            setLogged(null);
            setTimer({ issueId: block.issueId, issueKey: block.issueKey, startedAt: Date.now() });
          }
        : null,
    onDragBlock: setDrag,
  };

  const onDrop = (dropped: PlanDrag, span: BlockSpan) => {
    setDrag(null);
    if (dropped.kind === 'issue') place(dropped.issueId, span);
    else {
      const block = blocks.find((each) => each.id === dropped.blockId);
      if (block) place(block.issueId, span, block.id);
    }
  };

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <aside className="order-2 lg:order-1 lg:w-64 lg:shrink-0">
        <IssueList
          workspaceId={workspaceId}
          plannedMinutes={plannedByIssue(blocks)}
          onDragIssue={(issue) => setDrag(issue ? { kind: 'issue', issueId: issue.id } : null)}
          onPlan={openPicker}
        />
        <p className="mt-4 text-xs leading-relaxed text-faint">
          {t('myPlan.feedHint')}{' '}
          <Link
            href={accountHref('calendar')}
            className="text-muted underline underline-offset-2 hover:text-content"
          >
            {t('myPlan.feedLink')}
          </Link>
        </p>
      </aside>

      <section
        aria-label={t('myPlan.weekLabel')}
        className="order-1 min-w-0 flex-1 space-y-3 lg:order-2"
      >
        <WeekSteps
          title={weekTitle(week.days, (start, end) => t('calendar.span', { start, end }))}
          onThisWeek={todayIndex >= 0}
          onStep={(step) => setAnchor(step === 0 ? new Date() : shiftWeeks(anchor, step))}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <HoursPicker hours={hours} onChange={setHours} />
          <p className="hidden text-xs text-faint sm:block">{t('myPlan.keysHint')}</p>
        </div>
        {timer ? (
          <TimerBar
            workspaceId={workspaceId}
            timer={timer}
            onDone={(done) => {
              setTimer(null);
              setLogged(done);
            }}
          />
        ) : null}
        <PlanNotices logged={logged} problem={plan.problem} loadFailed={plan.loadFailed} />
        <DaySwitcher
          days={week.days}
          selected={selected}
          todayKey={todayKey}
          onSelect={setSelected}
        />

        <PlanGrid
          days={week.days}
          zone={zone}
          hours={hours}
          marks={week.days.map((day) =>
            dayMark(dateKey(day), daysOff, timeOff.data?.days ?? NO_DAYS),
          )}
          blocks={blocks}
          todayIndex={todayIndex}
          selected={selected}
          minute={minute}
          drag={drag}
          onDrop={onDrop}
          actions={actions}
        />
        {plan.blocks && plan.blocks.length === 0 ? (
          <p className="text-xs text-faint">{t('myPlan.empty')}</p>
        ) : null}
      </section>

      {picking ? (
        <PlanPicker
          heading={picking.heading}
          days={dayNames}
          window={hours}
          initial={picking.initial}
          submitLabel={picking.blockId ? t('myPlan.save') : t('myPlan.plan')}
          onSubmit={(pick) =>
            place(
              picking.issueId,
              pickedSpan(week.days[pick.dayIndex]!, pick.minute, pick.minutes, zone),
              picking.blockId,
            )
          }
          onClose={() => setPicking(null)}
        />
      ) : null}
    </div>
  );
}
