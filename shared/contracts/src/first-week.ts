import { can, type Permission, type Role } from './rbac.ts';

/**
 * Your first week: a short list on the workspace's landing for someone who
 * joined it (not the person who made it, who has the setup nudges in
 * `nudges.ts` instead). Each step ticks itself from what the person has
 * already done here; only a board opened, the device step skipped and the
 * list put away are kept, on their seat in the workspace.
 */

export const FIRST_WEEK_STEPS = ['profile', 'board', 'issue', 'chat', 'device', 'capture'] as const;

export type FirstWeekStep = (typeof FIRST_WEEK_STEPS)[number];

/**
 * What the person tells the server, as nothing else records it: a board
 * opened, the device step done on this device or skipped, and the list put
 * away (dismissed, or finished).
 */
export const FIRST_WEEK_MARKS = ['board', 'device', 'closed'] as const;

export type FirstWeekMark = (typeof FIRST_WEEK_MARKS)[number];

export type FirstWeekMarks = Readonly<Record<FirstWeekMark, boolean>>;

export const NO_FIRST_WEEK_MARKS: FirstWeekMarks = { board: false, device: false, closed: false };

/** Days after joining the list is offered; past them it stays away, done or not. */
export const FIRST_WEEK_SHOWN_DAYS = 14;

const DAY_MS = 86_400_000;

/**
 * What each step needs to be possible at all. A guest cannot take or file
 * an issue, so those steps are left out for them rather than shown undoable.
 */
const NEEDS: Readonly<Partial<Record<FirstWeekStep, Permission>>> = {
  board: 'project:read',
  issue: 'issue:update',
  chat: 'message:create',
  capture: 'issue:create',
};

/** The steps this role can do, in the list's order. */
export function firstWeekStepsFor(role: Role): FirstWeekStep[] {
  return FIRST_WEEK_STEPS.filter((step) => {
    const needed = NEEDS[step];
    return needed === undefined || can(role, needed);
  });
}

/** A stored set of marks as far as it can be trusted: only `true` under a known name counts. */
export function readFirstWeekMarks(raw: unknown): FirstWeekMarks {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return NO_FIRST_WEEK_MARKS;
  const stored = raw as Record<string, unknown>;
  return {
    board: stored.board === true,
    device: stored.device === true,
    closed: stored.closed === true,
  };
}

/** Who the list is for, and whether it still shows. */
export type FirstWeekSeat = {
  userId: string;
  /** Who made the workspace: they never see the list. */
  createdBy: string;
  joinedAt: Date;
  marks: FirstWeekMarks;
};

/** Shown to someone who joined, within their first days, until they put it away. */
export function firstWeekShown(seat: FirstWeekSeat, now: Date): boolean {
  if (seat.userId === seat.createdBy || seat.marks.closed) return false;
  const age = now.getTime() - seat.joinedAt.getTime();
  return age >= 0 && age < FIRST_WEEK_SHOWN_DAYS * DAY_MS;
}

export type FirstWeekStepState = { id: FirstWeekStep; done: boolean };

/** Each of the role's steps with whether it is done, in the list's order. */
export function firstWeekSteps(
  role: Role,
  done: Readonly<Record<FirstWeekStep, boolean>>,
): FirstWeekStepState[] {
  return firstWeekStepsFor(role).map((id) => ({ id, done: done[id] }));
}

/** How far along: steps done, steps in all, and whether that is every one. */
export function firstWeekProgress(steps: readonly FirstWeekStepState[]) {
  const done = steps.filter((step) => step.done).length;
  return { done, total: steps.length, finished: steps.length > 0 && done === steps.length };
}
