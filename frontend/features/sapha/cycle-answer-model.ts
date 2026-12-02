import { durationText } from '@robis/shared';

/** A board as a running cycle names it. */
type OnBoard = { projectName: string; projectKey: string };

/**
 * The running cycles on the board a question named: its key exactly, else
 * its name, else any board whose name holds the words. Every running cycle
 * when no board was named.
 */
export function cyclesOn<T extends OnBoard>(cycles: readonly T[], board: string | null): T[] {
  if (!board) return [...cycles];
  const wanted = board.trim().toLowerCase();
  const byKey = cycles.filter((c) => c.projectKey.toLowerCase() === wanted);
  if (byKey.length > 0) return byKey;
  const byName = cycles.filter((c) => c.projectName.toLowerCase() === wanted);
  if (byName.length > 0) return byName;
  return cycles.filter((c) => c.projectName.toLowerCase().includes(wanted));
}

/** A running cycle's hours: estimated, estimated and done, and open work with no estimate. */
type CycleHours = {
  estimatedMinutes?: number;
  estimatedDoneMinutes?: number;
  unestimatedOpen?: number;
};

/** How the hours left in a cycle are said: what is left, what is done of it, and what is not sized. */
export function hoursLeft(cycle: CycleHours): {
  left: string;
  done: string | null;
  unsized: string | null;
} {
  const planned = cycle.estimatedMinutes ?? 0;
  const doneMinutes = cycle.estimatedDoneMinutes ?? 0;
  const unestimated = cycle.unestimatedOpen ?? 0;
  const unsizedCount =
    unestimated === 0
      ? null
      : `${unestimated} open ${unestimated === 1 ? 'issue has' : 'issues have'} no estimate yet`;
  if (planned === 0) {
    return {
      left: 'Nothing in it is estimated yet, so there are no hours to count',
      done: null,
      unsized: unsizedCount,
    };
  }
  const remaining = Math.max(0, planned - doneMinutes);
  return {
    left:
      remaining === 0
        ? 'Every estimated hour is done'
        : `${durationText(remaining)} of estimated work left`,
    done:
      doneMinutes === 0
        ? 'none of it done yet'
        : `${durationText(doneMinutes)} of ${durationText(planned)} done`,
    // With hours still to go, unsized work means the real figure is higher.
    unsized: unsizedCount && remaining > 0 ? `${unsizedCount}, so it is likely more` : unsizedCount,
  };
}
