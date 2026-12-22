'use client';

import { PLAN_ROLES, PLAN_TASKS_MAX, type PlanRole } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import type { Member } from '../../lib/api.ts';
import { type AwayDays, lanesOf, type Schedule } from '../../lib/plan-model.ts';
import { daysOffOf, endDayOf, usableStart } from '../../lib/work-days.ts';
import { PlanDates } from './plan-dates.tsx';
import { PlanTaskCard, type TaskEdits } from './plan-task.tsx';
import { daysLabel, FIELD, laneAwayLine, planDay, ROLE_LABELS } from './plan-words.ts';

/**
 * The last step: the plan as lanes, one per person, each task placed in
 * time and showing what it waits for. Everything can be changed here; the
 * dates follow. Filing makes an issue with every task as a sub-issue.
 */
export function PlanReview({
  title,
  onTitle,
  startOn,
  onStartOn,
  daysOff,
  onDaysOff,
  plan,
  people,
  laneIds,
  edits,
  onAdd,
  removed,
  onUndo,
  questionsLeft,
  onQuestions,
  busy,
  error,
  notReady,
  onFile,
  awayNote = null,
  away,
}: {
  title: string;
  onTitle: (title: string) => void;
  /** The day work starts, as typed; empty for no due days. */
  startOn: string;
  onStartOn: (day: string) => void;
  /** Days nobody works besides weekends, in order. */
  daysOff: readonly string[];
  onDaysOff: (days: string[]) => void;
  plan: Schedule;
  /** Everyone who may be given a task. */
  people: readonly Member[];
  /** The people chosen for the plan, in the order their lanes show. */
  laneIds: readonly string[];
  edits: TaskEdits;
  onAdd: (task: { title: string; role: PlanRole; assigneeId: string | null }) => void;
  /** The title of the task just taken out, while it can be put back. */
  removed: string | null;
  onUndo: () => void;
  questionsLeft: number;
  onQuestions: () => void;
  busy: boolean;
  error: string | null;
  /** Why it cannot be added yet; null when it can. */
  notReady: string | null;
  onFile: () => void;
  /** Whose days away the dates work round, in words; null for nobody's. */
  awayNote?: string | null;
  /** Each person's days away as the plan's working days. */
  away?: AwayDays;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const byId = new Map(people.map((member) => [member.userId, member]));
  const lanes = lanesOf(plan.tasks, laneIds);
  // One person, or one long chain: marking every task would say nothing.
  const everyTaskSetsTheEnd = plan.tasks.every((task) => task.critical);
  const start = usableStart(startOn);
  // Read as the planner reads them, so the dates shown are the dates filed.
  const off = new Set(daysOffOf(daysOff));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!notReady && !busy) onFile();
  };
  return (
    <form
      onSubmit={submit}
      // Enter in a field keeps editing; only the button below adds the plan.
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement)
          event.preventDefault();
      }}
      className="space-y-6"
    >
      <div className="space-y-2">
        <label htmlFor="plan-title" className="text-sm font-medium text-content">
          The issue it goes under
        </label>
        <input
          id="plan-title"
          className={FIELD}
          maxLength={200}
          value={title}
          onChange={(event) => onTitle(event.target.value)}
        />
      </div>
      <PlanDates
        startOn={startOn}
        onStartOn={onStartOn}
        usable={start !== null}
        daysOff={daysOff}
        onDaysOff={onDaysOff}
      />
      <p className="text-sm text-muted">
        {plan.tasks.length} tasks, about {daysLabel(plan.finishDay, 'working day')} from start to
        finish
        {start && plan.tasks.length
          ? `, done by ${planDay(endDayOf(start, 0, plan.finishDay, off))}.`
          : '.'}
        {everyTaskSetsTheEnd
          ? ' One after another, every task moves the finish day if it runs late.'
          : ' Tasks marked as setting the finish day move it if they run late.'}
        {awayNote ? ` ${awayNote}` : null}
        {questionsLeft > 0 ? (
          <>
            {' '}
            <button
              type="button"
              onClick={onQuestions}
              className="text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              Answer {questionsLeft} more {questionsLeft === 1 ? 'question' : 'questions'}
            </button>
          </>
        ) : null}
      </p>
      <div className="space-y-5">
        {lanes.map((lane) => {
          const member = lane.assigneeId ? byId.get(lane.assigneeId) : undefined;
          const name = member?.name ?? 'Nobody yet';
          const awayLine =
            start && lane.assigneeId
              ? laneAwayLine(away?.get(lane.assigneeId), plan.finishDay, start, off)
              : null;
          return (
            <section key={lane.assigneeId ?? 'nobody'} aria-label={name} className="space-y-2">
              <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-content">
                {member ? (
                  <Avatar
                    name={member.name}
                    seed={member.userId}
                    avatar={member.avatar}
                    size="sm"
                  />
                ) : null}
                {name}
                <span className="text-xs font-normal text-muted">
                  {lane.tasks.length} {lane.tasks.length === 1 ? 'task' : 'tasks'}
                </span>
                {awayLine ? (
                  <span className="text-xs font-normal text-muted">{awayLine}</span>
                ) : null}
              </h3>
              {lane.tasks.length ? (
                <ol className="space-y-2">
                  {lane.tasks.map((task) => (
                    <PlanTaskCard
                      key={task.key}
                      task={task}
                      all={plan.tasks}
                      finishDay={plan.finishDay}
                      start={start}
                      off={off}
                      markCritical={!everyTaskSetsTheEnd}
                      people={people}
                      open={open === task.key}
                      onOpen={setOpen}
                      edits={edits}
                    />
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-muted">Nothing for {name} in this plan yet.</p>
              )}
            </section>
          );
        })}
      </div>
      {plan.tasks.length < PLAN_TASKS_MAX ? <AddTask people={people} onAdd={onAdd} /> : null}
      <p aria-live="polite" className="text-sm text-muted empty:hidden">
        {removed !== null ? (
          <>
            Took out {removed || 'the task'}.{' '}
            <button
              type="button"
              onClick={onUndo}
              className="text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              Undo
            </button>
          </>
        ) : null}
      </p>
      {error ? <InlineError>{error}</InlineError> : null}
      <Button
        type="submit"
        variant="primary"
        disabled={Boolean(notReady) || busy}
        aria-describedby={notReady ? 'plan-not-ready' : undefined}
      >
        {busy ? 'Adding to the board…' : `Add ${plan.tasks.length} tasks to the board`}
      </Button>
      {notReady ? (
        <p id="plan-not-ready" className="text-xs text-muted">
          {notReady}
        </p>
      ) : null}
    </form>
  );
}

function AddTask({
  people,
  onAdd,
}: {
  people: readonly Member[];
  onAdd: (task: { title: string; role: PlanRole; assigneeId: string | null }) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<PlanRole>('frontend');
  const [assigneeId, setAssigneeId] = useState('');
  const add = () => {
    if (!title.trim()) return;
    onAdd({ title, role, assigneeId: assigneeId || null });
    setTitle('');
  };
  return (
    <fieldset className="space-y-2 rounded-lg border border-dashed border-line p-3">
      <legend className="px-1 text-xs text-muted">Add a task</legend>
      <div className="grid gap-2 sm:grid-cols-[1fr_9rem_12rem_auto]">
        <input
          aria-label="New task title"
          className={FIELD}
          maxLength={200}
          placeholder="Write the help page…"
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <select
          aria-label="Kind of work"
          id={`${id}-role`}
          className={FIELD}
          value={role}
          onChange={(event) => setRole(event.target.value as PlanRole)}
        >
          {PLAN_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <select
          aria-label="Who does it"
          className={FIELD}
          value={assigneeId}
          onChange={(event) => setAssigneeId(event.target.value)}
        >
          <option value="">Nobody yet</option>
          {people.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </select>
        <Button onClick={add} disabled={!title.trim()}>
          Add
        </Button>
      </div>
    </fieldset>
  );
}
