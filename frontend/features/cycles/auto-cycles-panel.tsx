'use client';

import {
  CYCLE_COOLDOWN_MAX,
  CYCLE_WEEKS_MAX,
  CYCLE_WEEKS_MIN,
  CYCLES_AHEAD_MAX,
  CYCLES_AHEAD_MIN,
  contracts,
  firstFreeDay,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { SOLID_DISABLED, TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { cyclesKey, useCycles } from './use-cycles.ts';

/** A board's automatic cycles, as the workspace's list of boards has them. */
export type AutoCycleSettings = {
  cycleWeeks: number | null;
  cycleCooldownDays: number;
  cycleStartsOn: string | null;
  cyclesAhead: number;
  cycleAutoRollover: boolean;
};

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

/** Whole numbers from `min` to `max`, both included. */
const range = (min: number, max: number) =>
  Array.from({ length: max - min + 1 }, (_, index) => min + index);

/** A new schedule is two weeks long unless changed, as a cycle planned by hand is. */
const DEFAULT_WEEKS = 2;

/**
 * Automatic cycles, beside Plan a cycle among the board's actions, for
 * whoever may change the board: how long each is, the day the first
 * starts, the rest between them, how many to keep planned ahead, and
 * whether unfinished work moves on once one ends. Saving with them on plans
 * the current cycle and those ahead at once.
 */
export function AutoCyclesPanel({
  workspaceId,
  projectId,
  settings,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** Undefined while the board's settings load. */
  settings: AutoCycleSettings | undefined;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  if (!allowed || !settings) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('autoCycles.button')}
      </button>
      {open ? (
        <ToolDialog title={t('autoCycles.button')} onClose={() => setOpen(false)}>
          <AutoCyclesForm workspaceId={workspaceId} projectId={projectId} settings={settings} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function AutoCyclesForm({
  workspaceId,
  projectId,
  settings,
}: {
  workspaceId: string;
  projectId: string;
  settings: AutoCycleSettings;
}) {
  const { t, plural } = useT();
  const queryClient = useQueryClient();
  const cycles = useCycles(workspaceId, projectId);
  const explainId = useId();
  const [on, setOn] = useState(settings.cycleWeeks !== null);
  const [weeks, setWeeks] = useState(settings.cycleWeeks ?? DEFAULT_WEEKS);
  // The first day no cycle covers, unless a first day was chosen before.
  const [startsOn, setStartsOn] = useState(
    () => settings.cycleStartsOn ?? firstFreeDay(cycles.data?.cycles ?? [], localToday()),
  );
  const [cooldown, setCooldown] = useState(settings.cycleCooldownDays);
  const [ahead, setAhead] = useState(settings.cyclesAhead);
  const [rollover, setRollover] = useState(settings.cycleAutoRollover);

  const save = useMutation({
    mutationFn: () =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: on
          ? {
              cycleWeeks: weeks,
              cycleStartsOn: startsOn,
              cycleCooldownDays: cooldown,
              cyclesAhead: ahead,
              cycleAutoRollover: rollover,
              cycleTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }
          : { cycleWeeks: null },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
        queryClient.invalidateQueries({ queryKey: cyclesKey(workspaceId, projectId) }),
      ]);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!on || startsOn) save.mutate();
  }

  return (
    <form onSubmit={submit} data-auto-cycles className="space-y-3">
      <p id={explainId} className="text-xs text-faint">
        {t('autoCycles.explain')}
      </p>
      <label className="flex min-h-9 items-start gap-2 text-sm text-content">
        <input
          type="checkbox"
          data-auto-cycles-on
          checked={on}
          onChange={(event) => setOn(event.target.checked)}
          aria-describedby={explainId}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
        {t('autoCycles.on')}
      </label>
      <fieldset disabled={!on} className="space-y-2 disabled:opacity-60">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-xs text-muted">
          <label htmlFor={`${explainId}-weeks`}>{t('autoCycles.length')}</label>
          <select
            id={`${explainId}-weeks`}
            data-auto-cycles-weeks
            value={weeks}
            onChange={(event) => setWeeks(Number(event.target.value))}
            className={FIELD}
          >
            {range(CYCLE_WEEKS_MIN, CYCLE_WEEKS_MAX).map((n) => (
              <option key={n} value={n}>
                {plural('autoCycles.weeks', n)}
              </option>
            ))}
          </select>
          <label htmlFor={`${explainId}-starts`}>{t('autoCycles.startsOn')}</label>
          <input
            id={`${explainId}-starts`}
            type="date"
            data-auto-cycles-starts
            value={startsOn}
            required={on}
            onChange={(event) => setStartsOn(event.target.value)}
            className={FIELD}
          />
          <label htmlFor={`${explainId}-cooldown`}>{t('autoCycles.cooldown')}</label>
          <select
            id={`${explainId}-cooldown`}
            data-auto-cycles-cooldown
            value={cooldown}
            onChange={(event) => setCooldown(Number(event.target.value))}
            className={FIELD}
          >
            {range(0, CYCLE_COOLDOWN_MAX).map((n) => (
              <option key={n} value={n}>
                {n === 0 ? t('autoCycles.noCooldown') : plural('autoCycles.cooldownDays', n)}
              </option>
            ))}
          </select>
          <label htmlFor={`${explainId}-ahead`}>{t('autoCycles.ahead')}</label>
          <select
            id={`${explainId}-ahead`}
            data-auto-cycles-ahead
            value={ahead}
            onChange={(event) => setAhead(Number(event.target.value))}
            className={FIELD}
          >
            {range(CYCLES_AHEAD_MIN, CYCLES_AHEAD_MAX).map((n) => (
              <option key={n} value={n}>
                {plural('autoCycles.aheadCount', n)}
              </option>
            ))}
          </select>
        </div>
        <label className="flex min-h-9 items-start gap-2 text-sm text-content">
          <input
            type="checkbox"
            data-auto-cycles-rollover
            checked={rollover}
            onChange={(event) => setRollover(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
          />
          {t('autoCycles.rollover')}
        </label>
      </fieldset>
      <div className="flex items-center justify-end gap-3">
        <p aria-live="polite" className="text-xs text-faint">
          {save.isSuccess && !save.isPending ? t('autoCycles.saved') : ''}
        </p>
        <button
          type="submit"
          data-auto-cycles-save
          disabled={save.isPending || (on && !startsOn)}
          className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
        >
          {t('autoCycles.save')}
        </button>
      </div>
      {save.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(save.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
