import {
  type Database,
  holdLock,
  issueRelations,
  issues,
  issueVisibleTo,
  projectRowVisibleTo,
  projects,
  publishEvent,
  recordAudit,
} from '@robis/database';
import { contracts, isUuid, RELATED_MAX } from '@robis/shared';
import { and, count, eq, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

/** A link is kept once per pair, the lower id first. */
function ordered(a: string, b: string) {
  return a < b ? { lowId: a, highId: b } : { lowId: b, highId: a };
}

/**
 * Related to: two issues in one workspace that bear on each other, with no
 * direction and no waiting. Made or removed from either side; both issues
 * show it.
 */
export async function issueRelationRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /** An issue of the workspace on a board the viewer may read; not found otherwise. */
  async function issueIn(workspaceId: string, issueId: string, viewerId: string) {
    if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
    const [row] = await db
      .select({ id: issues.id, projectId: issues.projectId })
      .from(issues)
      .where(
        and(
          eq(issues.id, issueId),
          eq(issues.workspaceId, workspaceId),
          issueVisibleTo(viewerId, issues.id),
        ),
      );
    if (!row) throw ApiError.notFound('Issue not found');
    return row;
  }

  /**
   * Whichever side of each link is not this issue, in key order; one on a
   * private board the viewer is not on is left out.
   */
  async function relatedTo(issueId: string, viewerId: string) {
    const other = sql`case when ${issueRelations.lowId} = ${issueId} then ${issueRelations.highId} else ${issueRelations.lowId} end`;
    const related = await db
      .select({
        id: issues.id,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
        status: issues.status,
      })
      .from(issueRelations)
      .innerJoin(issues, sql`${issues.id} = ${other}`)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(
        and(
          or(eq(issueRelations.lowId, issueId), eq(issueRelations.highId, issueId)),
          projectRowVisibleTo(viewerId),
        ),
      )
      .orderBy(projects.key, issues.number);
    return { related };
  }

  /** Both issues changed: each board and open issue hears of it. */
  async function changed(
    request: FastifyRequest,
    issue: { id: string; projectId: string },
    other: { id: string; projectId: string } | null,
  ) {
    const { workspaceId } = currentMembership(request);
    const actorId = currentUser(request).id;
    for (const one of other ? [issue, other] : [issue]) {
      await publishEvent(db, {
        type: 'issue.updated',
        workspaceId,
        projectId: one.projectId,
        issueId: one.id,
        actorId,
      });
    }
    return relatedTo(issue.id, actorId);
  }

  serve(
    app,
    contracts['issues.related'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const viewerId = currentUser(request).id;
      const issue = await issueIn(currentMembership(request).workspaceId, issueId, viewerId);
      return relatedTo(issue.id, viewerId);
    },
  );

  serve(
    app,
    contracts['issues.addRelated'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId }, body: { otherId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(workspaceId, issueId, currentUser(request).id);
      const other = await issueIn(workspaceId, otherId, currentUser(request).id);
      if (other.id === issue.id) {
        throw ApiError.badRequest('An issue cannot be related to itself', 'self');
      }
      const pair = ordered(issue.id, other.id);
      const added = await db.transaction(async (tx) => {
        // One link at a time per workspace, so two made at once cannot both
        // pass the count below.
        await holdLock(tx, `relations:${workspaceId}`);
        const tooMany = async (id: string) => {
          const [{ n } = { n: 0 }] = await tx
            .select({ n: count() })
            .from(issueRelations)
            .where(or(eq(issueRelations.lowId, id), eq(issueRelations.highId, id)));
          return n >= RELATED_MAX;
        };
        const [existing] = await tx
          .select({ lowId: issueRelations.lowId })
          .from(issueRelations)
          .where(and(eq(issueRelations.lowId, pair.lowId), eq(issueRelations.highId, pair.highId)));
        if (existing) return false;
        if ((await tooMany(issue.id)) || (await tooMany(other.id))) {
          throw ApiError.conflict(
            `An issue is related to at most ${RELATED_MAX} others`,
            'too_many',
          );
        }
        await tx.insert(issueRelations).values({
          ...pair,
          workspaceId,
          createdBy: currentUser(request).id,
        });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.related_added',
          payload: { otherId: other.id },
        });
        return true;
      });
      return changed(request, issue, added ? other : null);
    },
  );

  serve(
    app,
    contracts['issues.removeRelated'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId, otherId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(workspaceId, issueId, currentUser(request).id);
      if (!isUuid(otherId)) throw ApiError.notFound('Not found');
      // Ids come back from the database in lower case; the pair is ordered the same way.
      const pair = ordered(issue.id, otherId.toLowerCase());
      const gone = await db.transaction(async (tx) => {
        const rows = await tx
          .delete(issueRelations)
          .where(
            and(
              eq(issueRelations.lowId, pair.lowId),
              eq(issueRelations.highId, pair.highId),
              eq(issueRelations.workspaceId, workspaceId),
            ),
          )
          .returning({ lowId: issueRelations.lowId });
        if (rows.length === 0) return false;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.related_removed',
          payload: { otherId },
        });
        return true;
      });
      const other = gone
        ? await issueIn(workspaceId, otherId, currentUser(request).id).catch(() => null)
        : null;
      return changed(request, issue, other);
    },
  );
}
