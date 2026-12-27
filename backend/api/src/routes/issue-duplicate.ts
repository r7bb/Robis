import { type Database, issueLabels, issues, issueVisibleTo, publishEvent } from '@robis/database';
import { contracts, isEstimatePoints, isUuid } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { fileIssue } from './issues.ts';

/** The longest title the API takes, and what marks a copy at its end. */
const TITLE_MAX = 200;
const COPY_MARK = ' (copy)';
/** Copies one person may make in a minute: a copy is one cheap call that files a whole issue. */
const COPIES_PER_MINUTE = 20;

/** A copy's title: the original's, cut to leave room for its mark. */
function copyTitle(title: string): string {
  return `${title.slice(0, TITLE_MAX - COPY_MARK.length).trimEnd()}${COPY_MARK}`;
}

/**
 * Duplicating an issue: a copy filed on its board as new work. What
 * describes the work comes with it (its words, priority, labels, estimate
 * and parent); what says where it stands does not (it starts in Todo, with
 * nobody on it and no day due). Straight onto the board, so it needs the
 * right to change the board's issues, which a guest, who suggests into
 * triage, does not have.
 */
export async function issueDuplicateRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const copyLimit = rateLimit({ name: 'issue-copies', limit: COPIES_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['issues.duplicate'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), copyLimit] },
    async (request, { params: { issueId } }, reply) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
      const [source] = await db
        .select()
        .from(issues)
        .where(
          and(
            eq(issues.id, issueId),
            eq(issues.workspaceId, workspaceId),
            issueVisibleTo(user.id, issues.id),
          ),
        )
        .limit(1);
      if (!source) throw ApiError.notFound('Issue not found');

      const copy = await db.transaction(async (tx) => {
        const made = await fileIssue(tx, auditActor(request), {
          user,
          workspaceId,
          projectId: source.projectId,
          input: {
            title: copyTitle(source.title),
            ...(source.description ? { description: source.description } : {}),
            status: 'TODO',
            priority: source.priority,
            estimateMinutes: source.estimateMinutes,
            // As the database keeps it: always one of the points offered.
            estimatePoints: isEstimatePoints(source.estimatePoints) ? source.estimatePoints : null,
            parentId: source.parentId,
          },
        });
        const tagged = await tx
          .select({ labelId: issueLabels.labelId })
          .from(issueLabels)
          .where(and(eq(issueLabels.issueId, source.id), eq(issueLabels.workspaceId, workspaceId)));
        if (tagged.length > 0) {
          await tx
            .insert(issueLabels)
            .values(tagged.map((t) => ({ issueId: made.id, labelId: t.labelId, workspaceId })));
        }
        return made;
      });

      await publishEvent(db, {
        type: 'issue.created',
        workspaceId,
        projectId: source.projectId,
        issueId: copy.id,
        actorId: user.id,
      });

      reply.status(201);
      return { issue: { id: copy.id, key: copy.key } };
    },
  );
}
