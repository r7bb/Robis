import { type Database, spaceThreadFollows } from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { threadIn } from './wire.ts';

/** Whether this person follows this thread. */
export async function followsThread(db: Database, threadId: string, userId: string) {
  const [row] = await db
    .select({ threadId: spaceThreadFollows.threadId })
    .from(spaceThreadFollows)
    .where(and(eq(spaceThreadFollows.threadId, threadId), eq(spaceThreadFollows.userId, userId)))
    .limit(1);
  return row !== undefined;
}

/**
 * Following a thread: anyone who can read it may, and then hears of each
 * new reply as whoever asked does. One's own choice, so not audited, as
 * following a space is not.
 */
export async function spaceThreadFollowRoutes(
  app: FastifyInstance,
  opts: { db: Database; writeLimit: preHandlerHookHandler },
) {
  const { db, writeLimit } = opts;
  const readers = [requireAuth, requireMembership(db, 'workspace:read'), writeLimit];

  serve(
    app,
    contracts['spaces.followThread'],
    { preHandler: readers },
    async (request, { params: { threadId } }) => {
      const { workspaceId } = currentMembership(request);
      const thread = await threadIn(db, workspaceId, threadId);
      await db
        .insert(spaceThreadFollows)
        .values({ workspaceId, threadId: thread.id, userId: currentUser(request).id })
        .onConflictDoNothing();
      return undefined;
    },
  );

  serve(
    app,
    contracts['spaces.unfollowThread'],
    { preHandler: readers },
    async (request, { params: { threadId } }) => {
      const { workspaceId } = currentMembership(request);
      const thread = await threadIn(db, workspaceId, threadId);
      await db
        .delete(spaceThreadFollows)
        .where(
          and(
            eq(spaceThreadFollows.threadId, thread.id),
            eq(spaceThreadFollows.userId, currentUser(request).id),
          ),
        );
      return undefined;
    },
  );
}
