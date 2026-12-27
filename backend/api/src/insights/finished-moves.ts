import { auditEvents, type Database, issues, projectRowVisibleTo, projects } from '@robis/database';
import { and, asc, eq, gte } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { StatusMove } from '../issues/status-stretches.ts';
import { type DoneIssue, type IssueSpan, issueSpan, workStretches } from './flow.ts';

/**
 * The finished work behind Insights' flow figures and its breakdown, read
 * from the `issue.status_changed` events the audit trail already keeps.
 * Nothing is stored; the moves are read and worked out on each request.
 */

/**
 * The database stamps `completed_at` and the API stamps the audit event, on
 * two clocks; this margin keeps an issue finished at the window's edge from
 * being dropped by the first filter before the second, exact one sees it.
 */
const CLOCK_MARGIN_MS = 24 * 60 * 60 * 1000;

/** The first filter's edge: a little before the window, for the two clocks. */
export function roughlySince(since: Date): Date {
  return new Date(since.getTime() - CLOCK_MARGIN_MS);
}

type MoveRow = {
  issueId: string;
  projectId: string;
  createdAt: Date;
  completedAt: Date | null;
  at: Date | null;
  payload: string | null;
};

/**
 * Every status move of each issue that is done and was finished in the
 * window, in trail order, for active projects (or one of them). Done issues
 * are found first by `completed_at`; their moves then come from the partial
 * index on status changes, however long ago the first of them was. An issue
 * filed already done has no move, and comes back once with nulls.
 */
export function finishedMoves(
  db: Database,
  workspaceId: string,
  /** Who is asking: a private board they are not on is left out (board-access.ts). */
  viewerId: string,
  since: Date,
  projectId?: string,
): Promise<MoveRow[]> {
  const roughly = roughlySince(since);
  return db
    .select({
      issueId: issues.id,
      projectId: issues.projectId,
      createdAt: issues.createdAt,
      completedAt: issues.completedAt,
      at: auditEvents.createdAt,
      payload: auditEvents.payload,
    })
    .from(issues)
    .innerJoin(projects, and(eq(projects.id, issues.projectId), eq(projects.archived, false)))
    .leftJoin(
      auditEvents,
      and(
        eq(auditEvents.workspaceId, issues.workspaceId),
        eq(auditEvents.entityId, issues.id),
        eq(auditEvents.eventType, 'issue.status_changed'),
      ),
    )
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(issues.status, 'DONE'),
        gte(issues.completedAt, roughly),
        projectId === undefined ? undefined : eq(issues.projectId, projectId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .orderBy(asc(issues.id), asc(auditEvents.seq));
}

/**
 * A move's from and to, read from the event's payload. Parsed here rather
 * than cast in SQL, so one row edited behind the application's back (the
 * hash chain's business) costs that move, not the whole page.
 */
function moveOf(row: MoveRow & { at: Date }, log: FastifyBaseLogger): StatusMove | null {
  try {
    const payload = JSON.parse(row.payload ?? '{}') as { from?: unknown; to?: unknown };
    const name = (value: unknown) => (typeof value === 'string' ? value : null);
    return { at: row.at, from: name(payload.from), to: name(payload.to) };
  } catch (error) {
    log.warn({ err: error, issueId: row.issueId }, 'a status move could not be read');
    return null;
  }
}

/** Each finished issue's span, with its project, by issue id. */
export function spansByIssue(
  rows: readonly MoveRow[],
  log: FastifyBaseLogger,
): Map<string, { projectId: string; span: IssueSpan }> {
  const byIssue = new Map<
    string,
    { projectId: string; issue: DoneIssue & { moves: StatusMove[] } }
  >();
  for (const row of rows) {
    const entry = byIssue.get(row.issueId) ?? {
      projectId: row.projectId,
      issue: { createdAt: row.createdAt, completedAt: row.completedAt, moves: [] },
    };
    const move = row.at === null ? null : moveOf({ ...row, at: row.at }, log);
    if (move) entry.issue.moves.push(move);
    byIssue.set(row.issueId, entry);
  }
  const spans = new Map<string, { projectId: string; span: IssueSpan }>();
  for (const [issueId, { projectId, issue }] of byIssue) {
    const span = issueSpan(issue);
    if (!span) continue;
    spans.set(issueId, { projectId, span: { ...span, work: workStretches(issue) } });
  }
  return spans;
}

/** Each issue's span, grouped by project. */
export function spansByProject(
  rows: readonly MoveRow[],
  log: FastifyBaseLogger,
): Map<string, IssueSpan[]> {
  const byProject = new Map<string, IssueSpan[]>();
  for (const { projectId, span } of spansByIssue(rows, log).values()) {
    byProject.set(projectId, [...(byProject.get(projectId) ?? []), span]);
  }
  return byProject;
}
