import {
  PLAN_TASK_DAYS_MAX,
  PLAN_TASKS_MAX,
  type PlanCreateRequest,
  type PlanDraft,
  type PlanRole,
  planOrder,
  planWouldLoop,
} from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';
import { daysOffOf, endDayOf, usableStart, workDayIndex } from './work-days.ts';

/**
 * A drafted project plan as the review step edits it: tasks with who does
 * each, how long, and what each waits for. Every edit returns a new list;
 * the schedule is worked out again from the list, so it never goes stale.
 */

export type PlanTask = {
  key: string;
  title: string;
  role: PlanRole;
  days: number;
  assigneeId: string | null;
  waitsFor: string[];
  /** Why it waits for each, from the draft: key to a short sentence. */
  because: Record<string, string>;
  /** Added by hand rather than drafted. */
  extra: boolean;
  /** Changed on the review step: kept as it is when the plan is drafted again. */
  edited?: true;
};

export type ScheduledTask = PlanTask & { start: number; end: number; critical: boolean };

export type Schedule = { tasks: ScheduledTask[]; finishDay: number };

/** Days a task added by hand starts at. */
const ADDED_TASK_DAYS = 1;

/**
 * The draft's tasks in the order the planner started them, so the schedule
 * worked out here matches its own (contract first) until something changes.
 * A task starts only after what it waits for ends, so this order is one
 * the waits allow.
 */
export function fromDraft(draft: PlanDraft): PlanTask[] {
  const byStart = [...draft.tasks].sort((a, b) => a.start - b.start);
  return byStart.map((task) => ({
    key: task.key,
    title: task.title,
    role: task.role,
    days: clampDays(task.days),
    assigneeId: task.assigneeId,
    waitsFor: task.waitsFor.map((wait) => wait.key),
    because: Object.fromEntries(task.waitsFor.map((wait) => [wait.key, wait.because])),
    extra: task.extra,
  }));
}

/** The tasks in an order they can be done in, or as given if they cannot. */
function ordered(tasks: readonly PlanTask[]): PlanTask[] {
  const order = planOrder(tasks);
  if (!order.ok) return [...tasks];
  const byKey = new Map(tasks.map((task) => [task.key, task]));
  return order.order.map((key) => byKey.get(key) as PlanTask);
}

/**
 * Each person's days away, as the plan's working days (0 is the first):
 * assignee id to the days they do no work on it.
 */
export type AwayDays = ReadonlyMap<string, ReadonlySet<number>>;
const NOBODY_AWAY: AwayDays = new Map();
const NO_DAYS: ReadonlySet<number> = new Set();

/** Nearly equal, as days are added up from fractions. */
const EPSILON = 1e-6;

/** `at`, or the start of the next day its person is not away when `at` falls on one. */
function firstFree(at: number, away: ReadonlySet<number>): number {
  let day = Math.floor(at + EPSILON);
  if (!away.has(day)) return at;
  while (away.has(day)) day += 1;
  return day;
}

/** Where `days` of work from `start` ends, stepping over the person's days away. */
function finishOf(start: number, days: number, away: ReadonlySet<number>): number {
  if (!away.size) return start + days;
  let at = firstFree(start, away);
  let left = days;
  while (left > EPSILON) {
    const day = Math.floor(at + EPSILON);
    if (away.has(day)) {
      at = day + 1;
      continue;
    }
    const used = Math.min(day + 1 - at, left);
    at += used;
    left -= used;
  }
  return at;
}

/**
 * When each task starts and ends, in working days: after everything it
 * waits for, and after its person's previous task, as one person does one
 * task at a time, and round the days they are away. A task nobody has yet
 * waits only for its waits.
 */
export function schedule(tasks: readonly PlanTask[], away: AwayDays = NOBODY_AWAY): Schedule {
  const ends = new Map<string, number>();
  const free = new Map<string, number>();
  const placed = ordered(tasks).map((task) => {
    const theirs = (task.assigneeId && away.get(task.assigneeId)) || NO_DAYS;
    const ready = Math.max(0, ...task.waitsFor.map((key) => ends.get(key) ?? 0));
    const start = firstFree(
      Math.max(ready, task.assigneeId ? (free.get(task.assigneeId) ?? 0) : 0),
      theirs,
    );
    const end = finishOf(start, task.days, theirs);
    ends.set(task.key, end);
    if (task.assigneeId) free.set(task.assigneeId, end);
    return { ...task, start, end, critical: false };
  });
  const finishDay = Math.max(0, ...placed.map((task) => task.end));
  const critical = criticalKeys(placed, finishDay, away);
  return {
    tasks: placed.map((task) => ({ ...task, critical: critical.has(task.key) })),
    finishDay,
  };
}

const touches = (a: number, b: number) => Math.abs(a - b) < EPSILON;

/**
 * The tasks that would push the finish day back if they ran late: those
 * ending on it, and, going back, whatever each of those started right after
 * (a wait, or the same person's task before), days away between them
 * counting as right after.
 */
function criticalKeys(
  placed: readonly ScheduledTask[],
  finishDay: number,
  away: AwayDays,
): Set<string> {
  const keys = new Set<string>();
  const queue = placed.filter((task) => finishDay > 0 && touches(task.end, finishDay));
  while (queue.length) {
    const task = queue.pop() as ScheduledTask;
    if (keys.has(task.key)) continue;
    keys.add(task.key);
    const theirs = (task.assigneeId && away.get(task.assigneeId)) || NO_DAYS;
    const before = placed.filter(
      (other) =>
        touches(firstFree(other.end, theirs), task.start) &&
        (task.waitsFor.includes(other.key) ||
          (task.assigneeId !== null && other.assigneeId === task.assigneeId)),
    );
    queue.push(...before);
  }
  return keys;
}

export function patchTask(
  tasks: readonly PlanTask[],
  key: string,
  patch: Partial<Pick<PlanTask, 'title' | 'days' | 'assigneeId'>>,
): PlanTask[] {
  return tasks.map((task) => (task.key === key ? { ...task, ...patch, edited: true } : task));
}

/** Days as typed, kept within what a task may be planned at. */
export function clampDays(days: number): number {
  if (!Number.isFinite(days) || days <= 0) return 0.5;
  return Math.min(PLAN_TASK_DAYS_MAX, Math.round(days * 2) / 2);
}

/** `waiting` waits for `on` too; null if that would close a loop. */
export function withWait(
  tasks: readonly PlanTask[],
  waiting: string,
  on: string,
): PlanTask[] | null {
  if (waiting === on || planWouldLoop(tasks, waiting, on)) return null;
  return tasks.map((task) =>
    task.key === waiting && !task.waitsFor.includes(on)
      ? { ...task, waitsFor: [...task.waitsFor, on], edited: true }
      : task,
  );
}

export function withoutWait(tasks: readonly PlanTask[], waiting: string, on: string): PlanTask[] {
  return tasks.map((task) =>
    task.key === waiting
      ? { ...task, waitsFor: task.waitsFor.filter((key) => key !== on), edited: true }
      : task,
  );
}

/** Without the task, and nothing waits for it any more. */
export function withoutTask(tasks: readonly PlanTask[], key: string): PlanTask[] {
  return tasks
    .filter((task) => task.key !== key)
    .map((task) =>
      task.waitsFor.includes(key)
        ? { ...task, waitsFor: task.waitsFor.filter((on) => on !== key) }
        : task,
    );
}

/** A task typed in on the review step, at the end, waiting for nothing yet. */
export function withTask(
  tasks: readonly PlanTask[],
  added: { title: string; role: PlanRole; assigneeId: string | null },
): PlanTask[] {
  if (tasks.length >= PLAN_TASKS_MAX) return [...tasks];
  const taken = new Set(tasks.map((task) => task.key));
  let n = 1;
  while (taken.has(`added-${n}`)) n += 1;
  return [
    ...tasks,
    {
      key: `added-${n}`,
      title: added.title.trim(),
      role: added.role,
      days: ADDED_TASK_DAYS,
      assigneeId: added.assigneeId,
      waitsFor: [],
      because: {},
      extra: true,
    },
  ];
}

/** What the task's issue says: why it waits, in the draft's words. */
function noteOf(task: PlanTask, titles: Map<string, string>): string | undefined {
  const lines = task.waitsFor.flatMap((key) => {
    const why = task.because[key];
    return why ? [`Waits for ${titles.get(key) ?? key}: ${why}`] : [];
  });
  return lines.length ? lines.join('\n') : undefined;
}

/** The request that files the plan, its tasks in the order they can be done. */
export function toCreateBody(
  plan: {
    planId: string;
    title: string;
    description?: string;
    startOn?: string | null;
    daysOff?: readonly string[];
    /** Each person's days away, by assignee id, worked round. */
    timeOff?: TimeOff;
  },
  tasks: readonly PlanTask[],
): PlanCreateRequest {
  const titles = new Map(tasks.map((task) => [task.key, task.title]));
  const due = dueDays(tasks, plan.startOn ?? null, plan.daysOff, plan.timeOff);
  return {
    planId: plan.planId,
    title: plan.title.trim(),
    ...(plan.description?.trim() ? { description: plan.description.trim() } : {}),
    ...(due ? { dueOn: due.finish } : {}),
    tasks: ordered(tasks).map((task) => ({
      key: task.key,
      title: task.title.trim(),
      assigneeId: task.assigneeId,
      days: task.days,
      ...(due?.byKey.has(task.key) ? { dueOn: due.byKey.get(task.key) } : {}),
      ...(task.waitsFor.length ? { waitsFor: task.waitsFor } : {}),
      ...(noteOf(task, titles) ? { note: noteOf(task, titles) } : {}),
    })),
  };
}

/** Each person's days away as dates, by assignee id. */
export type TimeOff = ReadonlyMap<string, readonly string[]>;

/**
 * Each person's days away as the plan's working days, when it starts on
 * `startOn` with `daysOff`: a day away on a weekend, a day off or before the
 * start changes nothing, so it is left out.
 */
export function awayDaysOf(
  startOn: string | null,
  daysOff: readonly string[],
  timeOff: TimeOff,
): AwayDays {
  const start = startOn ? usableStart(startOn) : null;
  if (!start) return NOBODY_AWAY;
  const off = new Set(daysOffOf(daysOff));
  const away = new Map<string, ReadonlySet<number>>();
  for (const [person, days] of timeOff) {
    const indices = days
      .map((day) => workDayIndex(start, day, off))
      .filter((index): index is number => index !== null);
    if (indices.length) away.set(person, new Set(indices));
  }
  return away;
}

/**
 * The day each task is due when the plan starts on `startOn`: the working
 * day its stretch of the schedule ends on, skipping weekends, the days off
 * given and each person's days away, and the plan's last for the whole.
 * None without a usable start day.
 */
export function dueDays(
  tasks: readonly PlanTask[],
  startOn: string | null,
  daysOff: readonly string[] = [],
  timeOff: TimeOff = new Map(),
): { byKey: Map<string, string>; finish: string } | null {
  const start = startOn ? usableStart(startOn) : null;
  const off = new Set(daysOffOf(daysOff));
  if (!start || !tasks.length) return null;
  const plan = schedule(tasks, awayDaysOf(start, daysOff, timeOff));
  const byKey = new Map(
    plan.tasks.map((task) => [task.key, endDayOf(start, task.start, task.end, off)]),
  );
  return { byKey, finish: endDayOf(start, 0, plan.finishDay, off) };
}

/** One row per person on the plan, in the order given, then tasks nobody has. */
export function lanesOf<T extends PlanTask>(
  tasks: readonly T[],
  people: readonly string[],
): { assigneeId: string | null; tasks: T[] }[] {
  const lanes = people.map((assigneeId) => ({
    assigneeId: assigneeId as string | null,
    tasks: tasks.filter((task) => task.assigneeId === assigneeId),
  }));
  const nobody = tasks.filter((task) => !task.assigneeId || !people.includes(task.assigneeId));
  return [...lanes, ...(nobody.length ? [{ assigneeId: null, tasks: nobody }] : [])];
}

/** A title the board's new parent issue starts with. */
export function planTitle(app: string): string {
  const name = app.trim() || 'project';
  return `Build the ${name}`.slice(0, 200);
}

/**
 * A new draft, after more answers, that keeps what the person already did:
 * tasks they changed stay as they left them, tasks they added stay, and
 * tasks they took out stay out. Waits on a task no longer in the plan go.
 */
export function redrafted(
  fresh: readonly PlanTask[],
  previous: readonly PlanTask[],
  dropped: ReadonlySet<string>,
): PlanTask[] {
  const edited = new Map(previous.filter((task) => task.edited).map((task) => [task.key, task]));
  const kept = fresh
    .filter((task) => !dropped.has(task.key))
    .map((task) => edited.get(task.key) ?? task);
  const added = previous.filter(
    (task) => task.key.startsWith('added-') && !kept.some((k) => k.key === task.key),
  );
  const merged = withKnownWaits([...kept, ...added]);
  if (planOrder(merged).ok) return merged;
  // Their arrows and the new draft's make a loop: keep what they changed and
  // added, with the new draft's arrows on its own tasks. The draft never
  // waits for a task added by hand, so this cannot loop.
  const freshWaits = new Map(fresh.map((task) => [task.key, task.waitsFor]));
  const calmer = withKnownWaits(
    merged.map((task) => {
      const waitsFor = freshWaits.get(task.key);
      return waitsFor ? { ...task, waitsFor } : task;
    }),
  );
  return planOrder(calmer).ok ? calmer : [...fresh];
}

/** Waits on a task no longer in the plan go. */
function withKnownWaits(tasks: readonly PlanTask[]): PlanTask[] {
  const keys = new Set(tasks.map((task) => task.key));
  return tasks.map((task) =>
    task.waitsFor.every((key) => keys.has(key))
      ? task
      : { ...task, waitsFor: task.waitsFor.filter((key) => keys.has(key)) },
  );
}

/** Why the plan cannot be added yet, in words in the reader's language; null when it can. */
export function notReadyReason(
  title: string,
  tasks: readonly PlanTask[],
  locale: Locale = 'en',
): string | null {
  if (!title.trim()) return translate(locale, 'plan.notReady.title');
  if (!tasks.length) return translate(locale, 'plan.notReady.noTasks');
  if (tasks.some((task) => !task.title.trim())) return translate(locale, 'plan.notReady.untitled');
  if (!planOrder(tasks).ok) return translate(locale, 'plan.notReady.loop');
  return null;
}
