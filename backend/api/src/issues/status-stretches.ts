import { ISSUE_STATUSES, type IssueStatus } from '@robis/shared';

/**
 * Time an issue spent in each status, from its status moves alone: pure, so
 * the issue page and Insights count stretches by one rule, checked without
 * a database (tests/status-times.test.ts).
 */

export type StatusMove = { at: Date; from: string | null; to: string | null };
export type StatusTime = { status: IssueStatus; ms: number };

const KNOWN: ReadonlySet<string> = new Set(ISSUE_STATUSES);

function knownStatus(value: string | null): value is IssueStatus {
  return value !== null && KNOWN.has(value);
}

/**
 * Time spent in each status before the last move, oldest moves first. Each
 * stretch ends at a move and belongs to the status that move left. The
 * first starts when the issue was filed, unless `fromFiling` is false (the
 * oldest moves were not read, so the start is unknown). A move naming no
 * known status, or a clock running backwards, costs that stretch only.
 * Statuses in board order; none spent no time.
 */
export function finishedStatusTimes(
  filedAt: Date,
  moves: readonly StatusMove[],
  fromFiling = true,
): StatusTime[] {
  const spent = new Map<IssueStatus, number>();
  moves.forEach((move, index) => {
    const start = index === 0 ? (fromFiling ? filedAt : null) : moves[index - 1]?.at;
    if (!start || !knownStatus(move.from)) return;
    const ms = move.at.getTime() - start.getTime();
    if (ms > 0) spent.set(move.from, (spent.get(move.from) ?? 0) + ms);
  });
  return ISSUE_STATUSES.flatMap((status) => {
    const ms = spent.get(status);
    return ms ? [{ status, ms }] : [];
  });
}

/**
 * The status an issue was in at a moment, from its moves in trail order
 * and the status it has now: the last move before the moment says where it
 * went; with none before, the first move after says where it came from;
 * with no moves at all, it has always been where it is now.
 */
export function statusAt(moves: readonly StatusMove[], at: Date, current: string): string | null {
  const time = at.getTime();
  let last: StatusMove | undefined;
  for (const move of moves) {
    if (move.at.getTime() > time) return last ? last.to : move.from;
    last = move;
  }
  return last ? last.to : current;
}
