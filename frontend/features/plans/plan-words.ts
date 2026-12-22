import type { PlanRole } from '@robis/shared';

/** The words the plan screens share, so each kind of work reads the same everywhere. */

export const ROLE_LABELS: Record<PlanRole, string> = {
  design: 'Design',
  frontend: 'Front end',
  backend: 'Back end',
  testing: 'Testing',
};

export const PLATFORM_LABELS = {
  web: 'A website or web app',
  phone: 'A phone app',
  api: 'An API for other apps',
} as const;

/** A text field on the plan screens. */
export const FIELD =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** A chip that is on or off (aria-pressed), such as a kind of work or a wait. */
export const TOGGLE_CHIP =
  'rounded-full border border-line px-2 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-content';

/** "1 day", "2.5 days". */
export function daysLabel(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** A working day counted from the start, as people say it: day 1 is the first. */
export function dayRange(start: number, end: number): string {
  const first = Math.floor(start) + 1;
  const last = Math.max(first, Math.ceil(end));
  return first === last ? `Day ${first}` : `Days ${first} to ${last}`;
}

/** Why a plan could not be drafted or filed, in words for the person waiting. */
export function planProblem(code: string | undefined, fallback: string): string {
  if (code === 'planner_unavailable')
    return 'The planner is not answering just now. Try again in a moment.';
  if (code === 'plan_refused')
    return 'The planner could not read that. Try describing the app in a sentence or two.';
  if (code === 'rate_limited')
    return 'That is a lot of plans in a minute. Wait a moment and try again.';
  if (code === 'bad_assignee')
    return 'Someone on the plan is no longer in this workspace. Pick them again.';
  if (code === 'plan_loop')
    return 'Some tasks wait for each other in a loop. Take one of those waits away.';
  return fallback;
}
