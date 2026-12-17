import {
  type Database,
  pgErrorCode,
  publishEvent,
  recordAudit,
  spaceFollows,
  spaceReplies,
  spaces,
  spaceThreads,
  UNIQUE_VIOLATION,
} from '@robis/database';
import { can, contracts, SPACES_PER_WORKSPACE_MAX } from '@robis/shared';
import { and, count, desc, eq, isNull, max, sql } from 'drizzle-orm';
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
import { rateLimit } from '../plugins/rate-limit.ts';
import { spaceDuplicateRoutes } from '../spaces/duplicate-routes.ts';
import { spaceEditRoutes } from '../spaces/edit-routes.ts';
import { spaceIssueLinkRoutes } from '../spaces/issue-link-routes.ts';
import { leadingPeople, leadingReplies, sinceOf } from '../spaces/leaders.ts';
import { spacePinRoutes } from '../spaces/pin-routes.ts';
import { spaceReplyRoutes } from '../spaces/reply-routes.ts';
import { similarThreadRoutes } from '../spaces/similar.ts';
import { spaceThreadFollowRoutes } from '../spaces/thread-follow-routes.ts';
import { notifyThreadMentions } from '../spaces/thread-mentions.ts';
import {
  assertSpaceOpen,
  reactionTotal,
  type SpaceRow,
  spaceIn,
  type ThreadRow,
  threadIn,
  threadSummaries,
} from '../spaces/wire.ts';
import { spaceWordEditRoutes } from '../spaces/word-edit-routes.ts';

/** Spaces, threads and replies a person may write in an hour, as on the feed. */
const WRITES_PER_HOUR = 60;
const HOUR_MS = 3_600_000;
/** Threads a space's list shows at once. */
const THREADS_SHOWN = 100;
/** How far back "top" looks for the most reacted to. */
const TOP_CANDIDATES = 300;

/**
 * Spaces: topics within the workspace where questions and ideas get a
 * thread and replies nest. Anyone who may post on the feed may start a
 * space or a thread; anyone who may comment there may reply. Starting and
 * taking down are audited without the words, as feed posts are.
 */
export async function spaceRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const writeLimit = rateLimit({ name: 'space-write', limit: WRITES_PER_HOUR, windowMs: HOUR_MS });

  /** Open spaces re-read. Never fails the request. */
  async function notify(request: FastifyRequest, spaceId: string, threadId: string | null) {
    const { workspaceId } = currentMembership(request);
    try {
      await publishEvent(db, {
        type: 'space.changed',
        workspaceId,
        spaceId,
        threadId,
        actorId: currentUser(request).id,
      });
    } catch (error) {
      request.log.warn({ err: error }, 'spaces: change not published');
    }
  }

  /** Each space with how many threads it has and when it last moved. */
  async function spaceList(workspaceId: string, userId: string, only?: string) {
    const lastActivity = max(spaceThreads.lastActivityAt);
    // Counted as the Unanswered sort lists them: questions with no answer marked.
    const unanswered = sql<number>`(count(*) filter (where ${spaceThreads.kind} = 'question' and ${spaceThreads.solvedReplyId} is null and ${spaceThreads.duplicateOfId} is null))::int`;
    const followed = new Set(
      (
        await db
          .select({ id: spaceFollows.spaceId })
          .from(spaceFollows)
          .where(and(eq(spaceFollows.workspaceId, workspaceId), eq(spaceFollows.userId, userId)))
      ).map((row) => row.id),
    );
    const rows = await db
      .select({
        space: spaces,
        threadCount: count(spaceThreads.id),
        unansweredCount: unanswered,
        lastActivityAt: lastActivity,
      })
      .from(spaces)
      .leftJoin(spaceThreads, eq(spaceThreads.spaceId, spaces.id))
      .where(and(eq(spaces.workspaceId, workspaceId), only ? eq(spaces.id, only) : undefined))
      .groupBy(spaces.id)
      .orderBy(desc(sql`coalesce(${lastActivity}, ${spaces.createdAt})`));
    return rows.map(({ space, threadCount, unansweredCount, lastActivityAt }) => ({
      ...wireSpace(space),
      threadCount,
      unansweredCount,
      lastActivityAt: lastActivityAt ? new Date(lastActivityAt) : null,
      following: followed.has(space.id),
    }));
  }

  const wireSpace = (space: SpaceRow) => ({
    id: space.id,
    name: space.name,
    description: space.description,
    createdBy: space.createdBy,
    createdAt: space.createdAt,
    archivedAt: space.archivedAt,
  });

  serve(
    app,
    contracts['spaces.list'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request) => ({
      spaces: await spaceList(currentMembership(request).workspaceId, currentUser(request).id),
    }),
  );

  serve(
    app,
    contracts['spaces.create'],
    { preHandler: [requireAuth, requireMembership(db, 'post:create'), writeLimit] },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const [{ n } = { n: 0 }] = await db
        .select({ n: count() })
        .from(spaces)
        .where(eq(spaces.workspaceId, workspaceId));
      if (n >= SPACES_PER_WORKSPACE_MAX) {
        throw ApiError.conflict(
          `A workspace holds up to ${SPACES_PER_WORKSPACE_MAX} spaces`,
          'too_many_spaces',
        );
      }
      let created: SpaceRow;
      try {
        created = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(spaces)
            .values({
              workspaceId,
              name: body.name,
              description: body.description ?? '',
              createdBy: user.id,
            })
            .returning();
          // Whoever starts a space hears about its threads.
          await tx.insert(spaceFollows).values({ workspaceId, spaceId: row!.id, userId: user.id });
          await recordAudit(tx, auditActor(request), {
            workspaceId,
            entityType: 'space',
            entityId: row!.id,
            eventType: 'space.created',
            payload: { name: row!.name },
          });
          return row!;
        });
      } catch (error) {
        if (pgErrorCode(error) === UNIQUE_VIOLATION) {
          throw ApiError.conflict('There is a space by that name already', 'space_exists');
        }
        throw error;
      }
      await notify(request, created.id, null);
      return {
        space: {
          ...wireSpace(created),
          threadCount: 0,
          unansweredCount: 0,
          lastActivityAt: null,
          following: true,
        },
      };
    },
  );

  /** A space's threads in the order asked for. */
  async function threadsOf(spaceId: string, sort: 'active' | 'new' | 'top' | 'unanswered') {
    const base = db.select().from(spaceThreads);
    if (sort === 'unanswered') {
      return base
        .where(
          and(
            eq(spaceThreads.spaceId, spaceId),
            eq(spaceThreads.kind, 'question'),
            isNull(spaceThreads.solvedReplyId),
            // A duplicate's answer is in the first thread, so it waits for nothing.
            isNull(spaceThreads.duplicateOfId),
          ),
        )
        .orderBy(desc(spaceThreads.createdAt), desc(spaceThreads.id))
        .limit(THREADS_SHOWN);
    }
    const order = sort === 'new' ? spaceThreads.createdAt : spaceThreads.lastActivityAt;
    // Pinned threads first, the latest pinned at the top; then the order asked for.
    return base
      .where(eq(spaceThreads.spaceId, spaceId))
      .orderBy(
        sql`${spaceThreads.pinnedAt} is null`,
        desc(spaceThreads.pinnedAt),
        desc(order),
        desc(spaceThreads.id),
      )
      .limit(sort === 'top' ? TOP_CANDIDATES : THREADS_SHOWN);
  }

  serve(
    app,
    contracts['spaces.threads'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request, { params: { spaceId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const space = await spaceIn(db, workspaceId, spaceId);
      const rows: ThreadRow[] = await threadsOf(space.id, query.sort);
      let threads = await threadSummaries(db, rows);
      if (query.sort === 'top') {
        threads = threads
          .sort(
            (a, b) =>
              Number(b.pinnedAt !== null) - Number(a.pinnedAt !== null) ||
              reactionTotal(b.reactions) - reactionTotal(a.reactions),
          )
          .slice(0, THREADS_SHOWN);
      }
      const [listed] = await spaceList(workspaceId, currentUser(request).id, space.id);
      return { space: listed!, threads };
    },
  );

  serve(
    app,
    contracts['spaces.createThread'],
    { preHandler: [requireAuth, requireMembership(db, 'post:create'), writeLimit] },
    async (request, { params: { spaceId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const space = await spaceIn(db, workspaceId, spaceId);
      await assertSpaceOpen(db, space.id);
      const row = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(spaceThreads)
          .values({
            workspaceId,
            spaceId: space.id,
            authorId: user.id,
            kind: body.kind,
            title: body.title,
            body: body.body ?? '',
          })
          .returning();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_thread',
          entityId: created!.id,
          eventType: 'space.thread_created',
          payload: { kind: created!.kind, space: space.name },
        });
        return created!;
      });
      await notify(request, space.id, row.id);
      try {
        await notifyThreadMentions(db, {
          workspaceId,
          actorId: user.id,
          threadId: row.id,
          title: row.title,
          body: row.body,
        });
      } catch (error) {
        // The thread is saved: a missed notice must not make it look failed, or a retry doubles it.
        request.log.error({ err: error, threadId: row.id }, 'thread mention notices failed');
      }
      const [summary] = await threadSummaries(db, [row]);
      const { excerpt: _excerpt, ...rest } = summary!;
      return {
        thread: {
          ...rest,
          body: row.body,
          solvedReplyId: null,
          spaceName: space.name,
          spaceArchived: false,
          linkedIssues: [],
          duplicateOf: null,
          followingThread: false,
        },
      };
    },
  );

  serve(
    app,
    contracts['spaces.deleteThread'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request, { params: { threadId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const thread = await threadIn(db, workspaceId, threadId);
      const own = thread.authorId === user.id;
      if (!can(role, own ? 'post:delete_own' : 'post:delete_any')) throw ApiError.forbidden();
      // Its duplicates open again as it goes; their spaces re-read too.
      const freed = await db
        .select({ id: spaceThreads.id, spaceId: spaceThreads.spaceId })
        .from(spaceThreads)
        .where(eq(spaceThreads.duplicateOfId, thread.id));
      await db.transaction(async (tx) => {
        // A solved thread points at one of its own replies: clear it first.
        await tx
          .update(spaceThreads)
          .set({ solvedReplyId: null })
          .where(eq(spaceThreads.id, thread.id));
        await tx.delete(spaceReplies).where(eq(spaceReplies.threadId, thread.id));
        await tx.delete(spaceThreads).where(eq(spaceThreads.id, thread.id));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_thread',
          entityId: thread.id,
          eventType: 'space.thread_deleted',
          payload: { kind: thread.kind, moderated: !own },
        });
      });
      await notify(request, thread.spaceId, thread.id);
      for (const open of freed) await notify(request, open.spaceId, open.id);
      return undefined;
    },
  );

  serve(
    app,
    contracts['spaces.leaders'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const since = sinceOf(query.period, new Date());
      const [people, replies] = await Promise.all([
        leadingPeople(db, workspaceId, since),
        leadingReplies(db, workspaceId, since),
      ]);
      return { people, replies };
    },
  );

  serve(
    app,
    contracts['spaces.follow'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), writeLimit] },
    async (request, { params: { spaceId } }) => {
      const { workspaceId } = currentMembership(request);
      const space = await spaceIn(db, workspaceId, spaceId);
      await db
        .insert(spaceFollows)
        .values({ workspaceId, spaceId: space.id, userId: currentUser(request).id })
        .onConflictDoNothing();
      return undefined;
    },
  );

  serve(
    app,
    contracts['spaces.unfollow'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), writeLimit] },
    async (request, { params: { spaceId } }) => {
      const { workspaceId } = currentMembership(request);
      const space = await spaceIn(db, workspaceId, spaceId);
      await db
        .delete(spaceFollows)
        .where(
          and(eq(spaceFollows.spaceId, space.id), eq(spaceFollows.userId, currentUser(request).id)),
        );
      return undefined;
    },
  );

  await spaceReplyRoutes(app, { db, notify, writeLimit });
  await spacePinRoutes(app, { db, notify, writeLimit });
  await spaceEditRoutes(app, { db, notify, writeLimit });
  await spaceWordEditRoutes(app, { db, notify, writeLimit });
  await spaceIssueLinkRoutes(app, { db, notify, writeLimit });
  await spaceDuplicateRoutes(app, { db, notify, writeLimit });
  await spaceThreadFollowRoutes(app, { db, writeLimit });
  await similarThreadRoutes(app, { db });
}
