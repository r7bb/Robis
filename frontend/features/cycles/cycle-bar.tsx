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
import { RetroEntry } from '../retros/retro-entry.tsx';
import { BurnUpChart } from './burn-up-chart.tsx';
import {
  addDays,
  addedLine,
  daysLeftLine,
  firstFreeDay,
  lastEnded,
  overlapLine,
  overlapping,
} from './cycle-days.ts';
import { CycleForecast } from './cycle-forecast.tsx';
import { LeftOverLine } from './left-over-line.tsx';
import { useCycleCheer } from './use-cycle-cheer.ts';
import { type Cycle, currentCycle, cyclesKey, useCycles } from './use-cycles.ts';

/** A new cycle is this long unless changed. */
const DEFAULT_DAYS = 14;

/** The chip: one height with the board's Mine and Filter beside it (board-filters.tsx). */
const CHIP =
  'h-11 max-w-64 items-center gap-2 rounded-full border bg-raised px-3.5 text-sm text-muted shadow-card transition-colors hover:border-muted/40 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 aria-expanded:text-content sm:h-8 sm:px-3 sm:text-xs';

/** The board's cycle running now, or the next, with every cycle and today; pending while they load. */
function useShownCycle(workspaceId: string, projectId: string) {
  const cycles = useCycles(workspaceId, projectId);
  const today = localToday();
  const all = cycles.data?.cycles ?? [];
  return { pending: cycles.isPending, all, cycle: currentCycle(all, today), today };
}

/** "Cycle 1, 6 days left", or "Cycle 2, starts Mon 5 Jan" for one still to come. */
function chipWords(
  cycle: NonNullable<ReturnType<typeof currentCycle>>,
  today: string,
  { t, locale }: Pick<ReturnType<typeof useT>, 't' | 'locale'>,
): string {
  const when =
    cycle.startsOn <= today
      ? daysLeftLine(today, cycle.endsOn, locale)
      : t('cycle.starts', { day: dayLine(cycle.startsOn) });
  return t('cycle.chip', { name: cycle.name, when });
}

/**
 * The board's current cycle (or the next) as a chip in its row of
 * controls: its name, a thin bar of what is done and the days left. It
 * opens the cycle's details under the row (`CycleDetails`). Room is kept
 * while the cycles load; with no cycle there is no chip. On a phone the
 * chip waits in the board's More menu instead (`variant="menu"`).
 */
export function CycleChip({
  workspaceId,
  projectId,
  open,
  onToggle,
  controls,
  showingOnly,
  variant = 'chip',
}: {
  workspaceId: string;
  projectId: string;
  /** Whether its details are open under the row. */
  open: boolean;
  onToggle: () => void;
  /** The id of the details it opens. */
  controls: string;
  /** The cycle the board is filtered to, if any. */
  showingOnly: string | undefined;
  /** A chip in the row (from a wide screen up), or an entry in the More menu (on a phone). */
  variant?: 'chip' | 'menu';
}) {
  const { pending, cycle, today } = useShownCycle(workspaceId, projectId);
  const words = useT();
  if (variant === 'menu') {
    if (!cycle) return null;
    return (
      <button
        type="button"
        aria-expanded={open}
        aria-controls={controls}
        onClick={onToggle}
        className={`${TOOL_BUTTON} md:hidden`}
      >
        {chipWords(cycle, today, words)}
      </button>
    );
  }
  if (pending) {
    return <span aria-hidden="true" className="hidden h-8 w-36 rounded-full bg-surface md:block" />;
  }
  if (!cycle) return null;
  return (
    <CycleChipButton
      cycle={cycle}
      words={chipWords(cycle, today, words)}
      open={open}
      onToggle={onToggle}
      controls={controls}
      filtered={showingOnly === cycle.id}
    />
  );
}

function CycleChipButton({
  cycle,
  words,
  open,
  onToggle,
  controls,
  filtered,
}: {
  cycle: NonNullable<ReturnType<typeof currentCycle>>;
  words: string;
  open: boolean;
  onToggle: () => void;
  controls: string;
  filtered: boolean;
}) {
  const { t } = useT();
  const counted = cycle.total - cycle.canceled;
  const share = counted > 0 ? Math.round((cycle.done / counted) * 100) : 0;
  const cheering = useCycleCheer({ id: cycle.id, done: cycle.done, counted });
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={controls}
        onClick={onToggle}
        data-cycle-chip=""
        title={words}
        className={`${CHIP} hidden md:inline-flex ${filtered || open ? 'border-accent/60' : 'border-line'}`}
      >
        <span aria-hidden="true" className="h-1 w-6 shrink-0 rounded-full bg-surface">
          <span
            // Finished while in view, the bar turns Done's green: the change is the news.
            className={`block h-full rounded-full transition-colors duration-500 ${cheering ? 'bg-emerald-400' : 'bg-accent'}`}
            style={{ width: `${share}%` }}
          />
        </span>
        <span className="min-w-0 truncate tabular-nums">{words}</span>
      </button>
      {/* Always there, so finishing the cycle is said aloud as well as shown on the bar. */}
      <span aria-live="polite" className="sr-only">
        {cheering ? t('cycle.allDone', { name: cycle.name }) : ''}
      </span>
    </>
  );
}

/**
 * Under the board's row of controls: the cycle's details when its chip is
 * open (how much is done, the days, the burn-up chart and forecast, and a
 * way to show only its issues), the line about work left over from the
 * last cycle, and the form for a new cycle when Plan a cycle opened it.
 */
export function CycleDetails({
  id,
  workspaceId,
  projectId,
  open,
  canPlan,
  canStartRetro,
  showingOnly,
  onShowOnly,
  planning,
  onPlanned,
}: {
  /** What the chip's aria-controls names. */
  id: string;
  workspaceId: string;
  projectId: string;
  /** Whether the chip has opened the details. */
  open: boolean;
  canPlan: boolean;
  /** Whether the reader may start a retrospective: whoever may edit the board's issues, as the server asks. */
  canStartRetro: boolean;
  /** The cycle the board is filtered to, if any. */
  showingOnly: string | undefined;
  onShowOnly: (cycleId: string | undefined) => void;
  /** Whether the form for a new cycle is open: the board's Plan a cycle opens it. */
  planning: boolean;
  /** The form is done with: planned, or let go of. */
  onPlanned: () => void;
}) {
  const { pending, all, cycle, today } = useShownCycle(workspaceId, projectId);
  if (pending) return <div id={id} hidden />;
  return (
    <div id={id}>
      {open && cycle ? (
        <CycleProgress
          workspaceId={workspaceId}
          projectId={projectId}
          cycle={cycle}
          ended={lastEnded(all, today)}
          canStartRetro={canStartRetro}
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
      {canPlan && planning ? (
        <PlanCycle
          workspaceId={workspaceId}
          projectId={projectId}
          firstDay={firstFreeDay(all, today)}
          planned={all}
          count={all.length}
          onDone={onPlanned}
        />
      ) : null}
    </div>
  );
}

function CycleProgress({
  workspaceId,
  projectId,
  cycle,
  ended,
  canStartRetro,
  today,
  showingOnly,
  onToggle,
}: {
  workspaceId: string;
  projectId: string;
  cycle: NonNullable<ReturnType<typeof currentCycle>>;
  /** The cycle that ended last, whose retrospective is the one usually wanted. */
  ended: Cycle | null;
  canStartRetro: boolean;
  today: string;
  showingOnly: boolean;
  onToggle: () => void;
}) {
  const counted = cycle.total - cycle.canceled;
  const share = counted > 0 ? Math.round((cycle.done / counted) * 100) : 0;
  const running = cycle.startsOn <= today;
  const { t, plural, locale } = useT();
  // Hours on a time board; points on a points or sizes board.
  const timed = useEstimateScale() === 'time';
  return (
    <div className="cycle-details mt-2 rounded-xl border border-line/60 bg-raised/40 px-3 py-2">
      {/* One line from a small screen up; on a phone its button wraps under it. */}
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 text-xs">
        <span className="font-medium text-content">{cycle.name}</span>
        <span aria-hidden="true" className="h-1 w-20 shrink-0 rounded-full bg-surface sm:w-28">
          <span className="block h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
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
          <button
            type="button"
            aria-pressed={showingOnly}
            onClick={onToggle}
            className={TOOL_BUTTON}
          >
            {t(showingOnly ? 'cycle.showEvery' : 'cycle.onlyThis')}
          </button>
          {ended ? (
            <RetroEntry
              workspaceId={workspaceId}
              projectId={projectId}
              subjectKind="cycle"
              subjectId={ended.id}
              subjectName={ended.name}
              canStart={canStartRetro}
              named
            />
          ) : null}
          {/* One still to start has nothing to look back on yet. */}
          {running ? (
            <RetroEntry
              workspaceId={workspaceId}
              projectId={projectId}
              subjectKind="cycle"
              subjectId={cycle.id}
              subjectName={cycle.name}
              canStart={canStartRetro}
            />
          ) : null}
        </span>
      </div>
      {running ? (
        <div className="mb-1">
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
