import type { ProjectUpdateHealth } from './http/project-updates.ts';
import type { MilestoneCounts } from './milestone-progress.ts';

/**
 * Board dependencies: one board waiting on another, as "Website relaunch
 * waits on Brand refresh". The sums behind them, kept apart from the API
 * and the page so they are tested on their own: whether a new link would
 * close a loop, the days a board's milestones say, whether a board is
 * finished, and when the page warns that the board waited on looks late.
 */

/** One link: `blockedId` waits on `blockerId`. */
export type BoardLink = { blockerId: string; blockedId: string };

/**
 * Whether making `blockedId` wait on `blockerId` would close a loop: the
 * blocker already waits on it, however far round, or they are one board.
 * Walks the links the blocker waits on, each board once, so a tangle of
 * links ends however it is drawn.
 */
export function wouldLoop(
  links: readonly BoardLink[],
  blockerId: string,
  blockedId: string,
): boolean {
  if (blockerId === blockedId) return true;
  const waitsOn = waitsOnOf(links);
  const seen = new Set<string>([blockerId]);
  const queue = [blockerId];
  for (let at = 0; at < queue.length; at++) {
    const ahead = (waitsOn.get(queue[at] as string) ?? []).filter((board) => !seen.has(board));
    if (ahead.includes(blockedId)) return true;
    for (const board of ahead) seen.add(board);
    queue.push(...ahead);
  }
  return false;
}

/** Each board with the boards it waits on. */
function waitsOnOf(links: readonly BoardLink[]): Map<string, string[]> {
  const waitsOn = new Map<string, string[]>();
  for (const link of links) {
    waitsOn.set(link.blockedId, [...(waitsOn.get(link.blockedId) ?? []), link.blockerId]);
  }
  return waitsOn;
}

/** A milestone as much as its days need: the day it is aimed at, and its counts. */
export type MilestoneDay = MilestoneCounts & { targetOn: string | null };

/** What a board's milestones say about its days, each a calendar day or null. */
export type MilestoneDays = {
  /** The earliest day of a milestone not yet reached: where the board is heading next. */
  nextOn: string | null;
  /** The latest day of a milestone not yet reached: when it means to be finished. */
  lastOn: string | null;
  /** The earliest day of a milestone with work still open: past today, it is late. */
  firstOpenOn: string | null;
};

/** Not reached: nothing in it yet, or something in it not done, as the milestones line counts. */
const notReached = (milestone: MilestoneCounts) =>
  milestone.total === 0 || milestone.done < milestone.total;

const earliest = (days: readonly string[]) =>
  days.reduce<string | null>((low, day) => (low === null || day < low ? day : low), null);

const latest = (days: readonly string[]) =>
  days.reduce<string | null>((high, day) => (high === null || day > high ? day : high), null);

/** The days a board's milestones say; a milestone with no day says nothing. */
export function milestoneDays(milestones: readonly MilestoneDay[]): MilestoneDays {
  const ahead = milestones
    .filter((milestone) => milestone.targetOn !== null && notReached(milestone))
    .map((milestone) => milestone.targetOn as string);
  const open = milestones
    .filter((milestone) => milestone.targetOn !== null && milestone.done < milestone.total)
    .map((milestone) => milestone.targetOn as string);
  return { nextOn: earliest(ahead), lastOn: latest(ahead), firstOpenOn: earliest(open) };
}

/** What the page knows of a board waited on, or held up. */
export type LinkedBoardFacts = {
  archived: boolean;
  /** Its issues on the board, out of triage; the done and the cancelled among them are closed. */
  totalIssues: number;
  openIssues: number;
  /** Its latest written update's health from the last thirty days; null when there is none. */
  health: ProjectUpdateHealth | null;
  /** The latest day of its milestones not yet reached. */
  lastOn: string | null;
  /** The earliest day of its milestones with work still open. */
  firstOpenOn: string | null;
};

/**
 * Whether a board no longer holds anything up: archived, or with issues
 * and every one of them closed. A board with no issues yet is not finished:
 * its work has not been written down.
 */
export function isFinished(
  board: Pick<LinkedBoardFacts, 'archived' | 'totalIssues' | 'openIssues'>,
) {
  return board.archived || (board.totalIssues > 0 && board.openIssues === 0);
}

/** Why the page warns about a board waited on; null for no warning. */
export type DependencyWarning =
  /** One of its milestones is past its day with work still open. */
  | { kind: 'overdue'; day: string }
  /** It means to finish after the day this board is heading for next. */
  | { kind: 'after'; day: string; ours: string }
  /** Its latest update says it is off track. */
  | { kind: 'off_track' }
  | null;

/**
 * Whether the board waited on looks late, from what the app can tell and
 * nothing else: a milestone of its past its day with work open; its last
 * milestone's day after the day of this board's next one (`ourNextOn`);
 * or its own latest update saying it is off track. The first that holds is
 * the one said. A finished board never warns, and with no days on either
 * side only its health can. `today` is a calendar day, `2026-12-26`.
 */
export function dependencyWarning(
  blocker: LinkedBoardFacts,
  ourNextOn: string | null,
  today: string,
): DependencyWarning {
  if (isFinished(blocker)) return null;
  if (blocker.firstOpenOn !== null && blocker.firstOpenOn < today) {
    return { kind: 'overdue', day: blocker.firstOpenOn };
  }
  if (blocker.lastOn !== null && ourNextOn !== null && blocker.lastOn > ourNextOn) {
    return { kind: 'after', day: blocker.lastOn, ours: ourNextOn };
  }
  if (blocker.health === 'off_track') return { kind: 'off_track' };
  return null;
}
