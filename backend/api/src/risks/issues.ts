import {
  boardVisibleTo,
  type Executor,
  FOREIGN_KEY_VIOLATION,
  issues,
  pgErrorCode,
  projects,
  recordAudit,
  riskIssues,
  risks,
  type Tx,
  users,
} from '@robis/database';
import {
  agentCan,
  arisingState,
  can,
  isUuid,
  RISK_ISSUES_MAX,
  type Role,
  riskKey,
} from '@robis/shared';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { lockRisk, riskIn } from './store.ts';
import type { Writer } from './write.ts';

/**
 * Issues that reduce a risk. A link is made to an issue of the same
 * workspace that the person linking can open, and a risk holds at most
 * `RISK_ISSUES_MAX`. A risk reads as everyone in the workspace reads it,
 * but each issue keeps its board's access: one on a private board the
 * reader is not on says only that it is hidden, never its key or title.
 */

const issueNotFound = () => ApiError.notFound('Issue not found');

/** An issue's key as a board shows it: `WEB-12`. */
const issueKey = sql<string>`upper(${projects.key}) || '-' || ${issues.number}`;

/** An issue of the workspace `viewerId` may open, with its key and board; a 404 otherwise. */
export async function issueToLink(
  db: Executor,
  workspaceId: string,
  issueId: string,
  viewerId: string,
) {
  if (!isUuid(issueId)) throw issueNotFound();
  const [row] = await db
    .select({ id: issues.id, key: issueKey, projectId: issues.projectId })
    .from(issues)
    .innerJoin(
      projects,
      and(eq(projects.id, issues.projectId), eq(projects.workspaceId, issues.workspaceId)),
    )
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        boardVisibleTo(viewerId, issues.projectId),
      ),
    )
    .limit(1);
  if (!row) throw issueNotFound();
  return row;
}

type Linked = { id: string; key: string; projectId: string };

/**
 * Before an issue is filed to reduce a risk: the filer may change the
 * register (a member, admin or owner, never an agent), and the risk is in
 * this workspace. Refused otherwise, and nothing is filed.
 */
export async function assertMayFileFor(
  db: Executor,
  workspaceId: string,
  filer: { role: Role; kind: string },
  riskId: string,
) {
  const manages = can(filer.role, 'risk:manage');
  if (!manages || (filer.kind === 'agent' && !agentCan(filer.role, 'risk:manage'))) {
    throw ApiError.forbidden(
      'Only those who may change the risk register file an issue for a risk',
    );
  }
  await riskIn(db, workspaceId, riskId);
}

/** The trail's entry for a link made or taken off: the risk's key and the issue's, no words. */
async function audit(
  tx: Tx,
  writer: Writer,
  at: { workspaceId: string; riskId: string; number: number },
  issue: Linked,
  linked: boolean,
) {
  await recordAudit(tx, writer, {
    workspaceId: at.workspaceId,
    entityType: 'risk',
    entityId: at.riskId,
    eventType: linked ? 'risk.issue_linked' : 'risk.issue_unlinked',
    // The board too, so an issue on a private board stays its people's to read of.
    payload: { key: riskKey(at.number), issueKey: issue.key, projectId: issue.projectId },
  });
}

/**
 * Link an issue to a risk, in the caller's transaction. Linking one
 * already linked changes nothing and is not recorded again. The risk's row
 * is held, so two links at once never pass the limit. True when it was
 * linked now.
 */
export async function linkIssue(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  riskId: string,
  issue: Linked,
): Promise<boolean> {
  const risk = await lockRisk(tx, workspaceId, riskId);
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(riskIssues)
    .where(eq(riskIssues.riskId, risk.id));
  const added = await tx
    .insert(riskIssues)
    .values({ riskId: risk.id, issueId: issue.id, workspaceId, linkedBy: writer.id })
    .onConflictDoNothing()
    .returning({ issueId: riskIssues.issueId })
    .catch((error: unknown) => {
      // The issue was deleted a moment ago.
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) throw issueNotFound();
      throw error;
    });
  if (added.length === 0) return false;
  if (n >= RISK_ISSUES_MAX) {
    throw ApiError.conflict(
      `A risk links ${RISK_ISSUES_MAX} issues at most; unlink one first`,
      'too_many_issues',
    );
  }
  await audit(tx, writer, { workspaceId, riskId: risk.id, number: risk.number }, issue, true);
  return true;
}

/**
 * Take an issue off a risk, in the caller's transaction; the issue itself
 * stays. One not linked changes nothing, and so does one the writer cannot
 * open (on a private board they are not on): what they cannot see is not
 * theirs to take off. Returns the board of the issue taken off, or null
 * when nothing was.
 */
export async function unlinkIssue(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  riskId: string,
  issueId: string,
): Promise<string | null> {
  const risk = await lockRisk(tx, workspaceId, riskId);
  if (!isUuid(issueId)) return null;
  const [issue] = await tx
    .select({ id: issues.id, key: issueKey, projectId: issues.projectId })
    .from(riskIssues)
    .innerJoin(issues, eq(issues.id, riskIssues.issueId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(riskIssues.riskId, risk.id),
        eq(riskIssues.issueId, issueId),
        boardVisibleTo(writer.id, issues.projectId),
      ),
    );
  if (!issue) return null;
  await tx
    .delete(riskIssues)
    .where(and(eq(riskIssues.riskId, risk.id), eq(riskIssues.issueId, issue.id)));
  await audit(tx, writer, { workspaceId, riskId: risk.id, number: risk.number }, issue, false);
  return issue.projectId;
}

/**
 * The issues linked to a risk, oldest link first, as `viewerId` may see
 * them: in one query, each saying whether its board lets them.
 */
export async function issuesOfRisk(
  db: Executor,
  workspaceId: string,
  riskId: string,
  viewerId: string,
) {
  const rows = await db
    .select({
      id: issues.id,
      key: issueKey,
      title: issues.title,
      status: issues.status,
      assigneeName: users.name,
      visible: sql<boolean>`${boardVisibleTo(viewerId, issues.projectId)}`,
    })
    .from(riskIssues)
    .innerJoin(
      issues,
      and(eq(issues.id, riskIssues.issueId), eq(issues.workspaceId, riskIssues.workspaceId)),
    )
    .innerJoin(
      projects,
      and(eq(projects.id, issues.projectId), eq(projects.workspaceId, issues.workspaceId)),
    )
    .leftJoin(users, eq(users.id, issues.assigneeId))
    .where(and(eq(riskIssues.riskId, riskId), eq(riskIssues.workspaceId, workspaceId)))
    .orderBy(asc(riskIssues.linkedAt), asc(riskIssues.issueId))
    .limit(RISK_ISSUES_MAX);
  return rows.map(({ visible, assigneeName, status, ...row }) =>
    visible
      ? {
          ...row,
          state: arisingState(status),
          assignee: assigneeName === null ? null : { name: assigneeName },
        }
      : { state: 'hidden' as const },
  );
}

/**
 * The risks an issue reduces, by key. The risk register is read by
 * everyone in the workspace, so the reader who may open the issue may read
 * these too.
 */
export async function risksOfIssue(db: Executor, workspaceId: string, issueId: string) {
  const rows = await db
    .select({ id: risks.id, number: risks.number, title: risks.title, status: risks.status })
    .from(riskIssues)
    .innerJoin(risks, and(eq(risks.id, riskIssues.riskId), eq(risks.workspaceId, workspaceId)))
    .where(and(eq(riskIssues.issueId, issueId), eq(riskIssues.workspaceId, workspaceId)))
    .orderBy(asc(risks.number));
  return rows.map(({ number, ...row }) => ({ ...row, key: riskKey(number) }));
}
