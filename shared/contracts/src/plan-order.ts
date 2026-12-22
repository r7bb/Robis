import { ESTIMATE_MINUTES_MAX } from './durations.ts';
import { PLAN_HOURS_PER_DAY } from './http/plans.ts';

/** A plan's task as far as order goes: its key and the keys it waits for. */
export type PlanLink = { key: string; waitsFor?: readonly string[] };

export type PlanOrder =
  | { ok: true; order: string[] }
  /**
   * repeat: two tasks share a key. unknown: a task waits for a key not in
   * the plan, or for itself. loop: these tasks wait for each other in a
   * circle, so none could start.
   */
  | { ok: false; problem: 'repeat' | 'unknown' | 'loop'; keys: string[] };

function problems(tasks: readonly PlanLink[]): PlanOrder | null {
  const seen = new Set<string>();
  const repeats = tasks.filter((t) => seen.has(t.key) || !seen.add(t.key)).map((t) => t.key);
  if (repeats.length) return { ok: false, problem: 'repeat', keys: repeats };
  const unknown = tasks
    .filter((t) => (t.waitsFor ?? []).some((k) => k === t.key || !seen.has(k)))
    .map((t) => t.key);
  if (unknown.length) return { ok: false, problem: 'unknown', keys: unknown };
  return null;
}

/**
 * An order the tasks can be done in, each after everything it waits for,
 * keeping the given order where the waits allow; or what is wrong.
 */
export function planOrder(tasks: readonly PlanLink[]): PlanOrder {
  const wrong = problems(tasks);
  if (wrong) return wrong;
  const left = new Map(tasks.map((t) => [t.key, new Set(t.waitsFor ?? [])]));
  const order: string[] = [];
  while (left.size) {
    const ready = [...left].find(([, waits]) => waits.size === 0)?.[0];
    if (ready === undefined) return { ok: false, problem: 'loop', keys: [...left.keys()] };
    order.push(ready);
    left.delete(ready);
    for (const waits of left.values()) waits.delete(ready);
  }
  return { ok: true, order };
}

/** Whether making `waiting` wait for `on` would close a loop. */
export function planWouldLoop(tasks: readonly PlanLink[], waiting: string, on: string): boolean {
  const next = tasks.map((t) =>
    t.key === waiting ? { key: t.key, waitsFor: [...(t.waitsFor ?? []), on] } : t,
  );
  const order = planOrder(next);
  return !order.ok && order.problem === 'loop';
}

/** A plan's days as an issue estimate: whole minutes, within the estimate's range. */
export function planEstimateMinutes(days: number): number {
  const minutes = Math.round(days * PLAN_HOURS_PER_DAY * 60);
  return Math.min(ESTIMATE_MINUTES_MAX, Math.max(1, minutes));
}
