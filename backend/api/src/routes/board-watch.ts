import { boardWatchers, type Database } from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { loadProject } from './projects.ts';

/**
 * Watching a board: whoever may read its issues can choose to hear of each
 * one that arrives on it (the worker's `notify-board-issue.ts` tells them).
 * Theirs alone, never shown to anyone else.
 */

/** Watches one person may set or take off in a minute. */
const WATCHES_PER_MINUTE = 30;

export async function boardWatchRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const watchLimit = rateLimit({
    name: 'board-watches',
    limit: WATCHES_PER_MINUTE,
    windowMs: 60_000,
  });

  async function watching(userId: string, projectId: string) {
    const [row] = await db
      .select({ projectId: boardWatchers.projectId })
      .from(boardWatchers)
      .where(and(eq(boardWatchers.userId, userId), eq(boardWatchers.projectId, projectId)));
    return { watching: !!row };
  }

  serve(
    app,
    contracts['projects.watching'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId);
      return watching(currentUser(request).id, project.id);
    },
  );

  serve(
    app,
    contracts['projects.watch'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), watchLimit] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const project = await loadProject(db, workspaceId, projectId);
      await db
        .insert(boardWatchers)
        .values({ userId, projectId: project.id, workspaceId })
        .onConflictDoNothing();
      return watching(userId, project.id);
    },
  );

  serve(
    app,
    contracts['projects.unwatch'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), watchLimit] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const project = await loadProject(db, workspaceId, projectId);
      await db
        .delete(boardWatchers)
        .where(and(eq(boardWatchers.userId, userId), eq(boardWatchers.projectId, project.id)));
      return watching(userId, project.id);
    },
  );
}
