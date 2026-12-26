import {
  type Database,
  projects,
  publishEvent,
  recordAudit,
  trashedIssues,
  users,
} from '@robis/database';
import { contracts, isUuid, TRASH_SHOWN_MAX, trashDaysLeft } from '@robis/shared';
import { and, count, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { purgeTrashed, restoreFromTrash } from '../issues/trash.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * The Trash: deleted issues wait here for 30 days. Whoever may delete an
 * issue may see what is here, bring one back, or delete it for good; the
 * workspace's own items only, never another's.
 */
const RESTORES_PER_MINUTE = 30;
const PURGES_PER_MINUTE = 30;

export async function trashRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const mayDelete = { preHandler: [requireAuth, requireMembership(db, 'issue:delete')] };
  // Restoring is heavy (many tables in one change), so it is paced.
  const mayRestore = {
    preHandler: [
      requireAuth,
      requireMembership(db, 'issue:delete'),
      rateLimit({ name: 'trash-restores', limit: RESTORES_PER_MINUTE, windowMs: 60_000 }),
    ],
  };
  // Deleting for good is past undoing, so it is an admin's, as deleting a
  // board is: never a member's or an agent's, whose deletes the Trash is
  // there to catch.
  const mayPurge = {
    preHandler: [
      requireAuth,
      requireMembership(db, 'project:delete'),
      rateLimit({ name: 'trash-purges', limit: PURGES_PER_MINUTE, windowMs: 60_000 }),
    ],
  };

  serve(app, contracts['trash.list'], mayDelete, async (request) => {
    const { workspaceId } = currentMembership(request);
    const mine = eq(trashedIssues.workspaceId, workspaceId);
    const rows = await db
      .select({
        issueId: trashedIssues.issueId,
        key: trashedIssues.key,
        title: trashedIssues.title,
        projectId: trashedIssues.projectId,
        boardName: projects.name,
        boardArchived: projects.archived,
        deletedById: users.id,
        deletedByName: users.name,
        deletedAt: trashedIssues.deletedAt,
        purgeAfter: trashedIssues.purgeAfter,
      })
      .from(trashedIssues)
      .leftJoin(
        projects,
        and(eq(projects.id, trashedIssues.projectId), eq(projects.workspaceId, workspaceId)),
      )
      .leftJoin(users, eq(users.id, trashedIssues.deletedBy))
      .where(mine)
      .orderBy(desc(trashedIssues.deletedAt), desc(trashedIssues.issueId))
      .limit(TRASH_SHOWN_MAX);
    const [{ total } = { total: 0 }] = await db
      .select({ total: count() })
      .from(trashedIssues)
      .where(mine);
    const now = new Date();
    return {
      total,
      items: rows.map(({ deletedById, deletedByName, boardName, boardArchived, ...row }) => ({
        ...row,
        // A board gone since leaves it naming none.
        projectId: boardName === null ? null : row.projectId,
        boardName,
        boardArchived: boardArchived ?? false,
        deletedBy:
          deletedById && deletedByName !== null ? { id: deletedById, name: deletedByName } : null,
        daysLeft: trashDaysLeft(row.purgeAfter, now),
      })),
    };
  });

  serve(app, contracts['trash.restore'], mayRestore, async (request, { params: { issueId } }) => {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(issueId)) throw ApiError.notFound('That issue is not in the Trash');
    const actor = { ...auditActor(request), id: currentUser(request).id };
    const issue = await db.transaction((tx) =>
      restoreFromTrash(tx, actor, { workspaceId, issueId }),
    );
    await publishEvent(db, {
      type: 'issue.created',
      workspaceId,
      projectId: issue.projectId,
      issueId: issue.id,
      actorId: actor.id,
    });
    return { issue };
  });

  serve(app, contracts['trash.purge'], mayPurge, async (request, { params: { issueId } }) => {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(issueId)) throw ApiError.notFound('That issue is not in the Trash');
    await db.transaction(async (tx) => {
      const [gone] = await purgeTrashed(
        tx,
        and(eq(trashedIssues.issueId, issueId), eq(trashedIssues.workspaceId, workspaceId))!,
      );
      if (!gone) throw ApiError.notFound('That issue is not in the Trash');
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'issue',
        entityId: issueId,
        eventType: 'issue.purged',
        payload: { key: gone.key, title: gone.title },
      });
    });
    return undefined;
  });

  serve(app, contracts['trash.empty'], mayPurge, async (request) => {
    const { workspaceId } = currentMembership(request);
    const purged = await db.transaction(async (tx) => {
      const gone = await purgeTrashed(tx, eq(trashedIssues.workspaceId, workspaceId));
      if (gone.length > 0) {
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'trash.emptied',
          payload: { count: gone.length },
        });
      }
      return gone.length;
    });
    return { purged };
  });
}
