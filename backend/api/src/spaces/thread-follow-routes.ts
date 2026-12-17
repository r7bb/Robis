import { type Database, spaceThreadFollows } from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { threadIn } from './wire.ts';

type Executor = Pick<Database, 'insert'>;

/**
 * Whether this person follows this thread: as they chose, or, never having
 * chosen, when they asked it.
 */
export async function followsThread(
  db: Database,
  thread: { id: string; authorId: string },
  userId: string,
) {
  const [row] = await db
    .select({ following: spaceThreadFollows.following })
    .from(spaceThreadFollows)
    .where(and(eq(spaceThreadFollows.threadId, thread.id), eq(spaceThreadFollows.userId, userId)))
    .limit(1);
  return row ? row.following : thread.authorId === userId;
}

/** Replying follows a thread, unless its replier already chose not to. */
export async function followOnReply(
  tx: Executor,
  follow: { workspaceId: string; threadId: string; userId: string },
) {
  await tx.insert(spaceThreadFollows).values(follow).onConflictDoNothing();
}

/** Record a choice to follow or not; the latest choice stands. */
async function choose(
  db: Database,
  follow: { workspaceId: string; threadId: string; userId: string },
  following: boolean,
) {
  await db
    .insert(spaceThreadFollows)
    .values({ ...follow, following })
    .onConflictDoUpdate({
      target: [spaceThreadFollows.threadId, spaceThreadFollows.userId],
      // Following again after not counts from now, so older replies stay old
      // news; pressing Follow twice keeps the first time, and nothing queued is lost.
      set: following
        ? {
            following,
            createdAt: sql`case when ${spaceThreadFollows.following} then ${spaceThreadFollows.createdAt} else now() end`,
          }
        : { following },
    });
}

/**
 * Following a thread: anyone who can read it may, and then hears of each
 * new reply as whoever asked does. Unfollowing is kept as a choice, so
 * replying later does not follow again, and whoever asked can stop
 * hearing too. One's own choice, so not audited, as following a space is not.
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
      await choose(db, { workspaceId, threadId: thread.id, userId: currentUser(request).id }, true);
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
      await choose(
        db,
        { workspaceId, threadId: thread.id, userId: currentUser(request).id },
        false,
      );
      return undefined;
    },
  );
}
