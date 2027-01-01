import {
  type Database,
  type Executor,
  holdLock,
  issues,
  issueVisibleTo,
  pgErrorCode,
  projectRowVisibleTo,
  projects,
  timeBlocks,
} from '@robis/database';
import {
  type BlockProblem,
  blockProblem,
  contracts,
  isUuid,
  TIME_BLOCKS_PER_WEEK_MAX,
  TIME_BLOCKS_READ_DAYS_MAX,
  weekStartUtc,
} from '@robis/shared';
import { and, asc, eq, gt, gte, lt, ne, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Plan my week: blocks of time a person plans to spend on issues. Each
 * person reads and changes only their own; nobody else's, admins included,
 * is ever found (a 404, as for a block that does not exist). Nothing is
 * written to the workspace's trail or sent to open pages, since both are
 * seen by others.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
/** Changes a person may make in a minute: a busy morning of dragging is well under this. */
const CHANGES_PER_MINUTE = 120;

const PROBLEMS: Record<BlockProblem, string> = {
  order: 'A block ends after it starts',
  step: 'A block starts and ends on a quarter hour',
  too_long: 'A block is twelve hours at most',
};

/** Someone leaving a workspace, or removed from it, loses their plan there. */
export async function forgetPlannedTime(tx: Executor, workspaceId: string, userId: string) {
  await tx
    .delete(timeBlocks)
    .where(and(eq(timeBlocks.workspaceId, workspaceId), eq(timeBlocks.userId, userId)));
}

const shown = {
  id: timeBlocks.id,
  issueId: timeBlocks.issueId,
  issueKey: sql<string>`${projects.key} || '-' || ${issues.number}`,
  issueTitle: issues.title,
  issueStatus: issues.status,
  startsAt: timeBlocks.startsAt,
  endsAt: timeBlocks.endsAt,
};

/** A span from the body, checked: on quarter hours, in order, twelve hours at most. */
function spanOf(body: { startsAt: string; endsAt: string }) {
  const start = new Date(body.startsAt).getTime();
  const end = new Date(body.endsAt).getTime();
  const problem = blockProblem({ start, end });
  if (problem) throw ApiError.badRequest(PROBLEMS[problem], problem);
  return { start, end };
}

type Owner = { workspaceId: string; userId: string };

/**
 * That the span fits among the person's other blocks here, under their
 * lock: over none of them, and within the week's most. `movingId` is the
 * block being moved, left out of both.
 */
async function assertRoom(
  tx: Executor,
  owner: Owner,
  span: { start: number; end: number },
  movingId?: string,
) {
  await holdLock(tx, `time-blocks:${owner.userId}:${owner.workspaceId}`);
  const mine = and(
    eq(timeBlocks.workspaceId, owner.workspaceId),
    eq(timeBlocks.userId, owner.userId),
    movingId ? ne(timeBlocks.id, movingId) : undefined,
  );
  const [clash] = await tx
    .select({ id: timeBlocks.id })
    .from(timeBlocks)
    .where(
      and(
        mine,
        lt(timeBlocks.startsAt, new Date(span.end)),
        gt(timeBlocks.endsAt, new Date(span.start)),
      ),
    )
    .limit(1);
  if (clash) throw ApiError.conflict('That time already has a block', 'overlap');
  const week = weekStartUtc(span.start);
  const [counted] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(timeBlocks)
    .where(
      and(
        mine,
        gte(timeBlocks.startsAt, new Date(week)),
        lt(timeBlocks.startsAt, new Date(week + WEEK_MS)),
      ),
    );
  if ((counted?.count ?? 0) >= TIME_BLOCKS_PER_WEEK_MAX) {
    throw ApiError.conflict(`A week holds ${TIME_BLOCKS_PER_WEEK_MAX} blocks at most`, 'week_full');
  }
}

/** One of the person's blocks, as the page shows it, or not found. */
async function blockOf(db: Executor, owner: Owner, blockId: string) {
  const [row] = await db
    .select(shown)
    .from(timeBlocks)
    .innerJoin(issues, eq(issues.id, timeBlocks.issueId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(timeBlocks.id, blockId),
        eq(timeBlocks.workspaceId, owner.workspaceId),
        eq(timeBlocks.userId, owner.userId),
        // A block on a private board they have come off is not theirs to see.
        projectRowVisibleTo(owner.userId),
      ),
    );
  if (!row) throw ApiError.notFound('Block not found');
  return row;
}

export async function timeBlockRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const writes = rateLimit({ name: 'time-blocks', limit: CHANGES_PER_MINUTE, windowMs: 60_000 });
  const ownerOf = (request: FastifyRequest): Owner => ({
    workspaceId: currentMembership(request).workspaceId,
    userId: currentUser(request).id,
  });

  serve(
    app,
    contracts['timeBlocks.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { query }) => {
      const owner = ownerOf(request);
      const from = new Date(query.from);
      const to = new Date(query.to);
      if (!(to > from)) throw ApiError.badRequest('The span must end after it starts', 'bad_range');
      if (to.getTime() - from.getTime() > TIME_BLOCKS_READ_DAYS_MAX * DAY_MS) {
        throw ApiError.badRequest(
          `One read covers ${TIME_BLOCKS_READ_DAYS_MAX} days at most`,
          'range_too_long',
        );
      }
      const blocks = await db
        .select(shown)
        .from(timeBlocks)
        .innerJoin(issues, eq(issues.id, timeBlocks.issueId))
        .innerJoin(projects, eq(projects.id, issues.projectId))
        .where(
          and(
            eq(timeBlocks.workspaceId, owner.workspaceId),
            eq(timeBlocks.userId, owner.userId),
            lt(timeBlocks.startsAt, to),
            gt(timeBlocks.endsAt, from),
            projectRowVisibleTo(owner.userId),
          ),
        )
        .orderBy(asc(timeBlocks.startsAt))
        // A span of nine days touches two weeks, each with its most.
        .limit(TIME_BLOCKS_PER_WEEK_MAX * 2);
      return { blocks };
    },
  );

  serve(
    app,
    contracts['timeBlocks.create'],
    { preHandler: [requireAuth, writes, requireMembership(db, 'issue:read')] },
    async (request, { body }) => {
      const owner = ownerOf(request);
      const span = spanOf(body);
      if (!isUuid(body.issueId)) throw ApiError.notFound('Issue not found');
      const [issue] = await db
        .select({ id: issues.id })
        .from(issues)
        .where(
          and(
            eq(issues.id, body.issueId),
            eq(issues.workspaceId, owner.workspaceId),
            issueVisibleTo(owner.userId, issues.id),
          ),
        );
      if (!issue) throw ApiError.notFound('Issue not found');
      const id = await db.transaction(async (tx) => {
        await assertRoom(tx, owner, span);
        const [row] = await tx
          .insert(timeBlocks)
          .values({
            ...owner,
            issueId: issue.id,
            startsAt: new Date(span.start),
            endsAt: new Date(span.end),
          })
          .returning({ id: timeBlocks.id })
          .catch((error: unknown) => {
            // The issue was deleted a moment ago.
            if (pgErrorCode(error) === '23503') throw ApiError.notFound('Issue not found');
            throw error;
          });
        return row!.id;
      });
      return { block: await blockOf(db, owner, id) };
    },
  );

  serve(
    app,
    contracts['timeBlocks.update'],
    { preHandler: [requireAuth, writes, requireMembership(db, 'issue:read')] },
    async (request, { params: { blockId }, body }) => {
      const owner = ownerOf(request);
      if (!isUuid(blockId)) throw ApiError.notFound('Block not found');
      const span = spanOf(body);
      await db.transaction(async (tx) => {
        await assertRoom(tx, owner, span, blockId);
        const moved = await tx
          .update(timeBlocks)
          .set({
            startsAt: new Date(span.start),
            endsAt: new Date(span.end),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(timeBlocks.id, blockId),
              eq(timeBlocks.workspaceId, owner.workspaceId),
              eq(timeBlocks.userId, owner.userId),
            ),
          )
          .returning({ id: timeBlocks.id });
        if (moved.length === 0) throw ApiError.notFound('Block not found');
      });
      return { block: await blockOf(db, owner, blockId) };
    },
  );

  serve(
    app,
    contracts['timeBlocks.remove'],
    { preHandler: [requireAuth, writes, requireMembership(db, 'issue:read')] },
    async (request, { params: { blockId } }) => {
      const owner = ownerOf(request);
      if (!isUuid(blockId)) throw ApiError.notFound('Block not found');
      const gone = await db
        .delete(timeBlocks)
        .where(
          and(
            eq(timeBlocks.id, blockId),
            eq(timeBlocks.workspaceId, owner.workspaceId),
            eq(timeBlocks.userId, owner.userId),
          ),
        )
        .returning({ id: timeBlocks.id });
      if (gone.length === 0) throw ApiError.notFound('Block not found');
      return undefined;
    },
  );
}
