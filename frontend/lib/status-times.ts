import type { IssueStatus } from '@robis/shared';

/**
 * Time an issue has spent in each status, all told: the stretches the
 * server counted before its last move, plus the one it is in now, measured
 * on this clock so it keeps counting while the page is open. Longest first;
 * a tie keeps the server's board order.
 */

export type StatusTime = { status: IssueStatus; ms: number };

export function allStatusTimes(
  finished: readonly StatusTime[],
  current: { status: IssueStatus; since: string | Date },
  now: Date = new Date(),
): StatusTime[] {
  const sinceMs = new Date(current.since).getTime();
  const nowStretch = Number.isNaN(sinceMs) ? 0 : Math.max(0, now.getTime() - sinceMs);
  const known = finished.some((time) => time.status === current.status);
  const merged = finished.map((time) =>
    time.status === current.status ? { ...time, ms: time.ms + nowStretch } : time,
  );
  const all = known ? merged : [...merged, { status: current.status, ms: nowStretch }];
  return [...all].sort((a, b) => b.ms - a.ms);
}
