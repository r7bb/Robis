import { z } from 'zod';
import { CLOSED_STATUSES, type IssuePriority, type IssueStatus } from './domain.ts';

/**
 * Resolve targets: how long an issue of each priority may stay open, set
 * per workspace and off until an admin sets one; a board may set its own
 * instead (`targetsFor`). The clock starts when the
 * issue is filed or its priority last changed; done or canceled stops it.
 * One rule for the card's mark, the issue page and the worker's notice.
 */

/** The priorities a target can be set for; an issue with no priority has none. */
export const RESOLVE_PRIORITIES = [
  'URGENT',
  'HIGH',
  'MEDIUM',
  'LOW',
] as const satisfies readonly IssuePriority[];

/** The longest target, in hours: ninety days. */
export const RESOLVE_TARGET_MAX_HOURS = 24 * 90;

/** The targets the settings offer, in hours: four hours to thirty days. */
export const RESOLVE_TARGET_CHOICES = [4, 8, 24, 48, 72, 168, 336, 720] as const;

const hours = z.number().int().min(1).max(RESOLVE_TARGET_MAX_HOURS);

/** Hours to resolve an issue of each priority; a priority left out has no target. */
export const resolveTargetsSchema = z.object({
  URGENT: hours.optional(),
  HIGH: hours.optional(),
  MEDIUM: hours.optional(),
  LOW: hours.optional(),
});

export type ResolveTargets = z.infer<typeof resolveTargetsSchema>;

/**
 * The targets that hold on a board: its own when it sets any, which replace
 * the workspace's entirely (a priority it leaves out has no target there),
 * or the workspace's when it follows them (null).
 */
export function targetsFor(
  workspaceTargets: ResolveTargets,
  boardTargets: ResolveTargets | null | undefined,
): ResolveTargets {
  return boardTargets ?? workspaceTargets;
}

const HOUR_MS = 3_600_000;

/** Once this share of the target or less is left, the target is near. */
const NEAR_SHARE = 0.2;

/** The hours allowed for a priority here, or null with no target. */
export function targetHours(targets: ResolveTargets, priority: IssuePriority): number | null {
  if (priority === 'NONE') return null;
  return targets[priority] ?? null;
}

type Clocked = {
  status: IssueStatus;
  priority: IssuePriority;
  /** When its priority was last set: filed, or changed since. Null for a card made offline. */
  prioritySince?: string | Date | null;
};

/** When an issue should be resolved by, or null with no target or no clock. */
export function resolveBy(issue: Clocked, targets: ResolveTargets): Date | null {
  const allowed = targetHours(targets, issue.priority);
  if (allowed === null || issue.prioritySince == null) return null;
  return new Date(new Date(issue.prioritySince).getTime() + allowed * HOUR_MS);
}

export type TargetMark = {
  /** Near: a fifth of the time or less is left. Past: the time is up. */
  state: 'near' | 'past';
  by: Date;
  hours: number;
};

/** Whether an open issue is near or past its target now; null when it is neither, or closed. */
export function targetMark(
  issue: Clocked,
  targets: ResolveTargets,
  now: Date = new Date(),
): TargetMark | null {
  if ((CLOSED_STATUSES as readonly IssueStatus[]).includes(issue.status)) return null;
  const by = resolveBy(issue, targets);
  const allowed = targetHours(targets, issue.priority);
  if (!by || allowed === null) return null;
  const left = by.getTime() - now.getTime();
  if (left <= 0) return { state: 'past', by, hours: allowed };
  if (left <= allowed * HOUR_MS * NEAR_SHARE) return { state: 'near', by, hours: allowed };
  return null;
}

/** "4 hours", "a day", "2 days", "a week", "30 days": a target as said in words. */
export function targetSpan(hoursAllowed: number): string {
  if (hoursAllowed < 24 || hoursAllowed % 24 !== 0) {
    return hoursAllowed === 1 ? 'an hour' : `${hoursAllowed} hours`;
  }
  const days = hoursAllowed / 24;
  if (days === 1) return 'a day';
  if (days % 7 === 0 && days <= 28) return days === 7 ? 'a week' : `${days / 7} weeks`;
  return `${days} days`;
}
