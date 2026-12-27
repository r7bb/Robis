import { boardVisibleTo, type Database, issues } from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import { and, count, eq, isNotNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

const copy = alias(issues, 'copy');

/**
 * How often each issue on a board was asked for again: the issues, from
 * any board, marked a copy of it, in triage or from their own page. The board shows
 * the count on the card, so the work people keep asking for stands out.
 */
export async function askedForRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['triage.askedFor'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(projectId)) return { counts: [] };
      const viewerId = currentUser(request).id;
      const rows = await db
        .select({ issueId: issues.id, count: count(copy.id) })
        .from(issues)
        .innerJoin(copy, eq(copy.duplicateOfId, issues.id))
        .where(
          and(
            eq(issues.workspaceId, workspaceId),
            eq(issues.projectId, projectId),
            eq(copy.workspaceId, workspaceId),
            isNotNull(copy.duplicateOfId),
            // Neither a private board they are not on, nor copies filed on one.
            boardVisibleTo(viewerId, issues.projectId),
            boardVisibleTo(viewerId, copy.projectId),
          ),
        )
        .groupBy(issues.id);
      return { counts: rows };
    },
  );
}
