import {
  boardWatchers,
  type Database,
  memberNow,
  projectRowVisibleTo,
  projects,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { contracts } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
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
/** Times one person may read their list of watched boards in a minute. */
const LISTS_PER_MINUTE = 60;
/** The most watched boards listed on the account page at once. */
const WATCHES_LISTED_MAX = 500;

export async function boardWatchRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const watchLimit = rateLimit({
    name: 'board-watches',
    limit: WATCHES_PER_MINUTE,
    windowMs: 60_000,
  });
  const listLimit = rateLimit({
    name: 'board-watch-lists',
    limit: LISTS_PER_MINUTE,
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
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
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
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      await db
        .insert(boardWatchers)
        .values({ userId, projectId: project.id, workspaceId })
        .onConflictDoNothing();
      return watching(userId, project.id);
    },
  );

  serve(
    app,
    contracts['boardWatches.list'],
    { preHandler: [requireAuth, listLimit] },
    async (request) => {
      const userId = currentUser(request).id;
      // Only where they are still a member: a watch left behind in a
      // workspace they have left says nothing about it. Membership alone is
      // enough here because every role may read issues, as watching needs.
      const boards = await db
        .select({
          workspaceId: workspaces.id,
          workspaceName: workspaces.name,
          projectId: projects.id,
          key: projects.key,
          name: projects.name,
        })
        .from(boardWatchers)
        .innerJoin(
          projects,
          and(
            eq(projects.id, boardWatchers.projectId),
            eq(projects.workspaceId, boardWatchers.workspaceId),
          ),
        )
        .innerJoin(workspaces, eq(workspaces.id, boardWatchers.workspaceId))
        .innerJoin(
          workspaceMembers,
          and(
            eq(workspaceMembers.workspaceId, boardWatchers.workspaceId),
            eq(workspaceMembers.userId, userId),
            memberNow(),
          ),
        )
        .where(
          and(
            eq(boardWatchers.userId, userId),
            eq(projects.archived, false),
            // A private board they have come off is not theirs to name.
            projectRowVisibleTo(userId),
          ),
        )
        .orderBy(asc(workspaces.name), asc(projects.name))
        .limit(WATCHES_LISTED_MAX);
      return { boards };
    },
  );

  serve(
    app,
    contracts['projects.unwatch'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), watchLimit] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      await db
        .delete(boardWatchers)
        .where(and(eq(boardWatchers.userId, userId), eq(boardWatchers.projectId, project.id)));
      return watching(userId, project.id);
    },
  );
}
