'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { cycleHoursLine } from '../../lib/estimate.ts';
import { dayLine } from '../../lib/i18n/format.ts';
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
 * The board's current cycle (or the next), as a bar of what is done, with
 * the days left and a way to show only its issues; and for planning, a new
 * cycle from today, two weeks unless changed.
 */
export function CycleBar({
  workspaceId,
  projectId,
  canPlan,
  showingOnly,
  onShowOnly,
}: {
  workspaceId: string;
  projectId: string;
  canPlan: boolean;
  /** The cycle the board is filtered to, if any. */
  showingOnly: string | undefined;
  onShowOnly: (cycleId: string | undefined) => void;
}) {
  const cycles = useCycles(workspaceId, projectId);
  const [planning, setPlanning] = useState(false);
  const today = localToday();
  const cycle = currentCycle(cycles.data?.cycles ?? [], today);
  // Its room kept while the cycles load, so the board below does not jump.
  if (cycles.isPending) {
    return (
      <div
        aria-hidden="true"
        className="mt-3 h-[5.25rem] rounded-lg border border-line bg-raised px-3 py-2.5"
      />
    );
  }
  if (!cycle && !canPlan) return null;

  // At the end of the card's row of buttons; gone while its form is open.
  const plan =
    canPlan && !planning ? (
      <button type="button" onClick={() => setPlanning(true)} className={`${TOOL_BUTTON} ml-auto`}>
        Plan a cycle
      </button>
    ) : null;

  return (
    <div className="mt-3 rounded-lg border border-line bg-raised px-3 py-2.5">
      {cycle ? (
        <CycleProgress
          workspaceId={workspaceId}
          cycle={cycle}
          today={today}
          showingOnly={showingOnly === cycle.id}
          onToggle={() => onShowOnly(showingOnly === cycle.id ? undefined : cycle.id)}
          plan={plan}
        />
      ) : (
        // On a phone its buttons are a thumb tall: they take the card's padding, not more room.
        <div className={`${ROW_OF_TOOLS} -my-2 justify-between sm:my-0`}>
          <p className="px-1.5 text-xs text-faint">No cycle planned on this board.</p>
          {plan}
        </div>
      )}
      <LeftOverLine
        workspaceId={workspaceId}
        projectId={projectId}
        cycles={cycles.data?.cycles ?? []}
        today={today}
        canPlan={canPlan}
      />
      {canPlan && planning ? (
        <PlanCycle
          workspaceId={workspaceId}
          projectId={projectId}
          firstDay={firstFreeDay(cycles.data?.cycles ?? [], today)}
          planned={cycles.data?.cycles ?? []}
          count={cycles.data?.cycles.length ?? 0}
          onDone={() => setPlanning(false)}
        />
      ) : null}
    </div>
  );
}

function CycleProgress({
  workspaceId,
  cycle,
  today,
  showingOnly,
  onToggle,
  plan,
}: {
  workspaceId: string;
  cycle: NonNullable<ReturnType<typeof currentCycle>>;
  today: string;
  showingOnly: boolean;
  onToggle: () => void;
  /** Plan a cycle, at the far end of the buttons under the bar. */
  plan: ReactNode;
}) {
  const counted = cycle.total - cycle.canceled;
  const share = counted > 0 ? Math.round((cycle.done / counted) * 100) : 0;
  const running = cycle.startsOn <= today;
  const [charting, setCharting] = useState(false);
  const cheering = useCycleCheer({ id: cycle.id, done: cycle.done, counted });
  return (
    <div>
      {/* Its name, then how it stands; on a narrow card the second wraps under the first. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span className="font-medium text-content">{cycle.name}</span>
        <span className="text-faint">
          {running ? daysLeftLine(today, cycle.endsOn) : `starts ${dayLine(cycle.startsOn)}`}
          {' · '}
          {cycle.done} of {counted} done
          {cycleHoursLine(cycle)}
          {running ? addedLine(cycle.added) : ''}
        </span>
      </div>
      <div aria-hidden="true" className="mt-2 h-1 rounded-full bg-surface">
        <div
          className={`h-full rounded-full bg-accent ${cheering ? 'cycle-bar-cheer' : ''}`}
          style={{ width: `${share}%` }}
        />
      </div>
      {running && counted > cycle.done ? (
        <CycleForecast workspaceId={workspaceId} cycleId={cycle.id} open={counted - cycle.done} />
      ) : null}
      {/* Always there, so finishing the cycle is said aloud as well as shown. */}
      <p aria-live="polite" className="text-xs">
        {cheering ? (
          <span className="cycle-cheer mt-1.5 inline-flex items-center gap-1.5 font-medium text-content">
            <span aria-hidden="true">🎉</span>
            Everything in {cycle.name} is done.
          </span>
        ) : null}
      </p>
      <div className={`${ROW_OF_TOOLS} -mb-2 mt-0.5 sm:mb-0 sm:mt-1.5`}>
        {running ? (
          <button
            type="button"
            aria-expanded={charting}
            onClick={() => setCharting((was) => !was)}
            className={TOOL_BUTTON}
          >
            {charting ? 'Hide chart' : 'Chart'}
          </button>
        ) : null}
        <button type="button" aria-pressed={showingOnly} onClick={onToggle} className={TOOL_BUTTON}>
          {showingOnly ? 'Show every issue' : 'Only this cycle'}
        </button>
        {plan}
      </div>
      {charting ? <BurnUpChart workspaceId={workspaceId} cycleId={cycle.id} /> : null}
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
  const [name, setName] = useState(`Cycle ${count + 1}`);
  const [startsOn, setStartsOn] = useState(firstDay);
  const [endsOn, setEndsOn] = useState(addDays(firstDay, DEFAULT_DAYS - 1));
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
  const overlap = overlapLine(overlapping(planned, startsOn, endsOn));

  const field =
    'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
  return (
    <form
      onSubmit={submit}
      aria-label="Plan a cycle"
      className="mt-2 flex flex-wrap items-center gap-2"
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="Name"
        maxLength={80}
        className={`${field} w-28`}
      />
      <input
        type="date"
        value={startsOn}
        onChange={(event) => setStartsOn(event.target.value)}
        aria-label="Starts"
        className={field}
      />
      <input
        type="date"
        value={endsOn}
        onChange={(event) => setEndsOn(event.target.value)}
        aria-label="Ends"
        className={field}
      />
      <button
        type="submit"
        // Days another cycle has are refused, so they cannot be planned.
        disabled={plan.isPending || !name.trim() || overlap !== null}
        className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
      >
        Plan it
      </button>
      <button type="button" onClick={onDone} className="text-xs text-faint hover:text-content">
        Cancel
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
