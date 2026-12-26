'use client';

import { planWouldLoop } from '@robis/shared';
import { useId } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { clampDays, type PlanTask, type ScheduledTask } from '../../lib/plan-model.ts';
import type { DaysOff } from '../../lib/work-days.ts';
import { dateRange, dayRange, daysLabel, FIELD, roleLabel, TOGGLE_CHIP } from './plan-words.ts';

export type TaskEdits = {
  patch: (key: string, patch: Partial<Pick<PlanTask, 'title' | 'days' | 'assigneeId'>>) => void;
  toggleWait: (waiting: string, on: string) => void;
  remove: (key: string) => void;
};

/**
 * One task in a person's lane: what it is, when, and what it waits for;
 * opened, every part of it can be changed. Where it sits in the plan shows
 * as a short bar, so a lane reads as a timeline at a glance.
 */
export function PlanTaskCard({
  task,
  all,
  finishDay,
  start,
  off,
  markCritical,
  people,
  open,
  onOpen,
  edits,
}: {
  task: ScheduledTask;
  all: readonly ScheduledTask[];
  finishDay: number;
  /** The day the plan starts, to show its dates; null to count days instead. */
  start: string | null;
  /** Days nobody works, which the dates step over. */
  off: DaysOff;
  /** Off when every task sets the finish day, so the mark would mean nothing. */
  markCritical: boolean;
  people: readonly Member[];
  open: boolean;
  onOpen: (key: string | null) => void;
  edits: TaskEdits;
}) {
  const { t, locale } = useT();
  const titles = new Map(all.map((other) => [other.key, other.title]));
  const waits = task.waitsFor.map((key) => titles.get(key) ?? key);
  const span = finishDay > 0 ? finishDay : 1;
  const critical = markCritical && task.critical;
  return (
    <li className={`rounded-lg border bg-raised ${critical ? 'border-accent/60' : 'border-line'}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpen(open ? null : task.key)}
        className="w-full space-y-1.5 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 break-words text-sm font-medium text-content">
            {task.title || t('plan.untitled')}
          </span>
          <span className="shrink-0 text-xs text-muted tabular-nums">
            {start
              ? dateRange(start, task.start, task.end, off, locale)
              : dayRange(task.start, task.end, locale)}
          </span>
        </span>
        <span className="block h-1 rounded-full" aria-hidden="true">
          <span
            className={`block h-1 rounded-full ${critical ? 'bg-accent' : 'bg-muted/40'}`}
            style={{
              marginLeft: `${(task.start / span) * 100}%`,
              width: `${Math.max(2, (task.days / span) * 100)}%`,
            }}
          />
        </span>
        <span className="flex flex-wrap gap-x-3 text-xs text-muted">
          <span>{roleLabel(task.role, locale)}</span>
          <span>{daysLabel(task.days, locale)}</span>
          {critical ? <span className="text-content">{t('plan.setsFinish')}</span> : null}
          {waits.length ? <span>{t('plan.waitsForList', { tasks: waits.join(', ') })}</span> : null}
        </span>
      </button>
      {open ? (
        <TaskEditor task={task} all={all} people={people} edits={edits} onOpen={onOpen} />
      ) : null}
    </li>
  );
}

function TaskEditor({
  task,
  all,
  people,
  edits,
  onOpen,
}: {
  task: ScheduledTask;
  all: readonly ScheduledTask[];
  people: readonly Member[];
  edits: TaskEdits;
  onOpen: (key: string | null) => void;
}) {
  const { t } = useT();
  const id = useId();
  const others = all.filter((other) => other.key !== task.key);
  return (
    <div className="space-y-3 border-t border-line px-3 py-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_6rem]">
        <div className="space-y-1">
          <label htmlFor={`${id}-title`} className="text-xs text-muted">
            {t('plan.taskTitle')}
          </label>
          <input
            id={`${id}-title`}
            className={FIELD}
            maxLength={200}
            value={task.title}
            onChange={(event) => edits.patch(task.key, { title: event.target.value })}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-who`} className="text-xs text-muted">
            {t('plan.who')}
          </label>
          <select
            id={`${id}-who`}
            className={FIELD}
            value={task.assigneeId ?? ''}
            onChange={(event) => edits.patch(task.key, { assigneeId: event.target.value || null })}
          >
            <option value="">{t('plan.nobodyYet')}</option>
            {people.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-days`} className="text-xs text-muted">
            {t('plan.daysField')}
          </label>
          <input
            id={`${id}-days`}
            className={FIELD}
            type="number"
            inputMode="decimal"
            min={0.5}
            max={60}
            step={0.5}
            // Kept as typed until it is left, so "1." on the way to "1.5" stays.
            key={task.days}
            defaultValue={task.days}
            onBlur={(event) => {
              const days = clampDays(Number(event.target.value));
              if (days !== task.days) edits.patch(task.key, { days });
              else event.target.value = String(days);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              event.currentTarget.blur();
            }}
          />
        </div>
      </div>
      {others.length ? (
        <fieldset className="space-y-1">
          <legend className="text-xs text-muted">{t('plan.waitsFor')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {others.map((other) => {
              const waiting = task.waitsFor.includes(other.key);
              const loops = !waiting && planWouldLoop(all, task.key, other.key);
              return (
                <button
                  key={other.key}
                  type="button"
                  aria-pressed={waiting}
                  disabled={loops}
                  title={loops ? t('plan.alreadyWaits', { title: other.title }) : undefined}
                  onClick={() => edits.toggleWait(task.key, other.key)}
                  className={TOGGLE_CHIP}
                >
                  {other.title || t('plan.untitled')}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onOpen(null)}>
          {t('plan.done')}
        </Button>
        <Button size="sm" variant="danger" onClick={() => edits.remove(task.key)}>
          {t('plan.removeTask')}
        </Button>
      </div>
    </div>
  );
}
