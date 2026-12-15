import {
  type AuditActor,
  type Executor,
  projects,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import { type BoardApprover, isUuid } from '@robis/shared';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Who approves a board's workflow work (agent workflows, slices 4 and 5):
 * a person an admin names per board, since projects have no lead. The
 * weekly update draft is for them and the stale review chaser tells them
 * on day 7. Only someone still here who can decide (a person, not a
 * guest) counts: one who left, or became a guest, is nobody.
 */

/** The person, if they may approve in this workspace now. */
export async function ableApprover(db: Executor, workspaceId: string, userId: string) {
  const [row] = await db
    .select({ id: users.id, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
        ne(workspaceMembers.role, 'GUEST'),
      ),
    );
  return row ?? null;
}

/** Every board that is not archived, with its approver if one still counts. */
export async function listApprovers(db: Executor, workspaceId: string): Promise<BoardApprover[]> {
  const rows = await db
    .select({
      projectId: projects.id,
      key: projects.key,
      name: projects.name,
      approverId: projects.workflowApproverId,
    })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.archived, false)))
    .orderBy(asc(projects.name));
  return Promise.all(
    rows.map(async ({ approverId, ...board }) => ({
      ...board,
      approver: approverId ? await ableApprover(db, workspaceId, approverId) : null,
    })),
  );
}

/** Name a board's approver, or nobody; recorded in the trail. */
export async function setApprover(
  tx: Tx,
  actor: AuditActor,
  input: { workspaceId: string; projectId: string; userId: string | null },
): Promise<BoardApprover> {
  const { workspaceId, projectId, userId } = input;
  if (!isUuid(projectId)) throw ApiError.notFound('Project not found');
  const person = userId ? await ableApprover(tx, workspaceId, userId) : null;
  if (userId && !person) {
    throw ApiError.badRequest(
      'Only a member of this workspace who is not a guest may approve',
      'bad_approver',
    );
  }
  const [board] = await tx
    .update(projects)
    .set({ workflowApproverId: userId })
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
    .returning({ projectId: projects.id, key: projects.key, name: projects.name });
  if (!board) throw ApiError.notFound('Project not found');
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'project',
    entityId: projectId,
    eventType: 'project.workflow_approver_set',
    payload: { approverId: userId },
  });
  return { ...board, approver: person };
}
