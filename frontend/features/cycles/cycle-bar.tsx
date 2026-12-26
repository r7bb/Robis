'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { cycleHoursLine, cyclePointsLine } from '../../lib/estimate.ts';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { dayLine } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ROW_OF_TOOLS, SOLID_DISABLED, TOOL_BUTTON } from '../board/board-classes.ts';
import { BurnUpChart } from './burn-up-chart.tsx';
import {
  addDays,
  addedLine,
  daysLeftLine,
  firstFreeDay,
  overlapLine,
  overlapping,
} from './cycle-days.ts';
import { CycleForecast } from './cycle-forecast.tsx';
import { LeftOverLine } from './left-over-line.tsx';
import { useCycleCheer } from './use-cycle-cheer.ts';
import { type Cycle, currentCycle, cyclesKey, useCycles } from './use-cycles.ts';

/** A new cycle is this long unless changed. */
const DEFAULT_DAYS = 14;

/**
 * The board's current cycle (or the next), in one quiet line: its name, a
 * thin bar of what is done, the days left, and a way to show only its
 * issues, with the chart and forecast a press away. With no cycle there is
 * no line; Plan a cycle, among the board's actions, opens the form here.
 */
export function CycleBar({
  workspaceId,
  projectId,
  canPlan,
  showingOnly,
  onShowOnly,
  planning,
  onPlanned,
}: {
  workspaceId: string;
  projectId: string;
  canPlan: boolean;
  /** The cycle the board is filtered to, if any. */
  showingOnly: string | undefined;
  onShowOnly: (cycleId: string | undefined) => void;
  /** Whether the form for a new cycle is open: the board's Plan a cycle opens it. */
  planning: boolean;
  /** The form is done with: planned, or let go of. */
  onPlanned: () => void;
}) {
  const cycles = useCycles(workspaceId, projectId);
  const today = localToday();
  const all = cycles.data?.cycles ?? [];
  const cycle = currentCycle(all, today);
  // The line's room kept while the cycles load, so the board below does not jump.
  if (cycles.isPending) {
    return (
      <div aria-hidden="true" className="mt-1 flex h-8 items-center">
        <span className="h-1 w-28 rounded-full bg-surface" />
      </div>
    );
  }
  const form =
    canPlan && planning ? (
      <PlanCycle
        workspaceId={workspaceId}
        projectId={projectId}
        firstDay={firstFreeDay(all, today)}
        planned={all}
        count={all.length}
        onDone={onPlanned}
      />
    ) : null;
  if (!cycle && !form) return null;

  return (
    <div className="mt-1">
      {cycle ? (
        <CycleProgress
          workspaceId={workspaceId}
          cycle={cycle}
          today={today}
          showingOnly={showingOnly === cycle.id}
          onToggle={() => onShowOnly(showingOnly === cycle.id ? undefined : cycle.id)}
        />
      ) : null}
      <LeftOverLine
        workspaceId={workspaceId}
        projectId={projectId}
        cycles={all}
        today={today}
        canPlan={canPlan}
      />
      {form}
    </div>
  );
}

function CycleProgress({
  workspaceId,
  cycle,
  today,
  showingOnly,
  onToggle,
}: {
  workspaceId: string;
  cycle: NonNullable<ReturnType<typeof currentCycle>>;
  today: string;
  showingOnly: boolean;
  onToggle: () => void;
}) {
  const counted = cycle.total - cycle.canceled;
  const share = counted > 0 ? Math.round((cycle.done / counted) * 100) : 0;
  const running = cycle.startsOn <= today;
  const [charting, setCharting] = useState(false);
  const cheering = useCycleCheer({ id: cycle.id, done: cycle.done, counted });
  const { t, plural, locale } = useT();
  // Hours on a time board; points on a points or sizes board.
  const timed = useEstimateScale() === 'time';
  return (
    <div>
      {/* One line from a small screen up; on a phone its buttons wrap under it. */}
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 text-xs">
        <span className="font-medium text-content">{cycle.name}</span>
        <span aria-hidden="true" className="h-1 w-20 shrink-0 rounded-full bg-surface sm:w-28">
          <span
            className={`block h-full rounded-full bg-accent ${cheering ? 'cycle-bar-cheer' : ''}`}
            style={{ width: `${share}%` }}
          />
        </span>
        <span className="tabular-nums text-faint">
          {running
            ? daysLeftLine(today, cycle.endsOn, locale)
            : t('cycle.starts', { day: dayLine(cycle.startsOn) })}
          {' · '}
          {plural('cycle.doneOf', counted, { done: cycle.done, total: counted })}
          {timed ? cycleHoursLine(cycle, locale) : cyclePointsLine(cycle, locale)}
          {running ? addedLine(cycle.added, locale) : ''}
        </span>
        <span className={ROW_OF_TOOLS}>
          {running ? (
            <button
              type="button"
              aria-expanded={charting}
              onClick={() => setCharting((was) => !was)}
              className={TOOL_BUTTON}
            >
              {t(charting ? 'cycle.hideDetails' : 'cycle.details')}
            </button>
          ) : null}
          <button
            type="button"
            aria-pressed={showingOnly}
            onClick={onToggle}
            className={TOOL_BUTTON}
          >
            {t(showingOnly ? 'cycle.showEvery' : 'cycle.onlyThis')}
          </button>
        </span>
      </div>
      {/* Always there, so finishing the cycle is said aloud as well as shown. */}
      <p aria-live="polite" className="text-xs">
        {cheering ? (
          <span className="cycle-cheer mb-1 inline-flex font-medium text-content">
            {t('cycle.allDone', { name: cycle.name })}
          </span>
        ) : null}
      </p>
      {charting ? (
        <div className="mb-2">
          {counted > cycle.done ? (
            <CycleForecast
              workspaceId={workspaceId}
              cycleId={cycle.id}
              open={counted - cycle.done}
            />
          ) : null}
          <BurnUpChart workspaceId={workspaceId} cycleId={cycle.id} />
        </div>
      ) : null}
    </div>
  );
}

function PlanCycle({
  workspaceId,
  projectId,
  firstDay,
  planned,
  count,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  /** The first day no cycle covers, which the new one starts on unless changed. */
  firstDay: string;
  /** The board's cycles, to say so when the days chosen share some with one. */
  planned: readonly Cycle[];
  count: number;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  // Translated without number formatting, so a name never carries a separator.
  const [name, setName] = useState(() => t('cycle.newName', { count: String(count + 1) }));
  const [startsOn, setStartsOn] = useState(firstDay);
  const [endsOn, setEndsOn] = useState(addDays(firstDay, DEFAULT_DAYS - 1));
  // Opened from the board's actions: straight to its name.
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => nameField.current?.focus(), []);
  const plan = useMutation({
    mutationFn: () =>
      call(contracts['cycles.create'], {
        params: { workspaceId, projectId },
        body: {
          name: name.trim(),
          startsOn,
          endsOn,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: cyclesKey(workspaceId, projectId) });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) plan.mutate();
  }
  const overlap = overlapLine(overlapping(planned, startsOn, endsOn), locale);

  const field =
    'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
  return (
    <form
      onSubmit={submit}
      aria-label={t('cycle.planLabel')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
      className="flex min-h-8 flex-wrap items-center gap-2 py-1"
    >
      <input
        ref={nameField}
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label={t('cycle.name')}
        maxLength={80}
        className={`${field} w-28`}
      />
      <input
        type="date"
        value={startsOn}
        onChange={(event) => setStartsOn(event.target.value)}
        aria-label={t('cycle.startsLabel')}
        className={field}
      />
      <input
        type="date"
        value={endsOn}
        onChange={(event) => setEndsOn(event.target.value)}
        aria-label={t('cycle.endsLabel')}
        className={field}
      />
      <button
        type="submit"
        // Days another cycle has are refused, so they cannot be planned.
        disabled={plan.isPending || !name.trim() || overlap !== null}
        className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
      >
        {t('cycle.planIt')}
      </button>
      <button type="button" onClick={onDone} className="text-xs text-faint hover:text-content">
        {t('cycle.cancel')}
      </button>
      {overlap ? (
        <p role="alert" className="basis-full text-xs text-amber-200">
          {overlap}
        </p>
      ) : null}
      {plan.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(plan.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
