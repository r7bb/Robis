import {
  askSnapshotRebuild,
  type BoardSnapshotRebuildJob,
  boardChangesPerDay,
  type Database,
  type Executor,
  mayReadBoard,
  projects,
  type SnapshotRebuildAsk,
} from '@robis/database';
import { can, contracts, isUuid } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit, strike } from '../plugins/rate-limit.ts';
import { rewindBoardAt } from '../reports/rewind.ts';
import { countUse } from '../usage.ts';

/** Moments rewound to in a minute: a handle dragged and let go, not a loop. */
const REWINDS_PER_MINUTE = 30;
/** Timelines read in a minute: one each time Rewind opens or its period moves. */
const TIMELINES_PER_MINUTE = 30;
/** A board's snapshots are asked to be rebuilt at most once in this long. */
const REBUILD_COOLDOWN_MS = 60 * 60 * 1000;

/**
 * Ask for a board's snapshots to be rebuilt, at most once an hour per
 * board, counted in the shared rate store so every instance keeps to it.
 * A count that cannot be read asks nothing: the rewind itself goes on.
 */
function rebuildAsker(db: Database, request: FastifyRequest) {
  return async (job: BoardSnapshotRebuildJob): Promise<SnapshotRebuildAsk> => {
    const board = `${job.workspaceId}:${job.boardId}`;
    try {
      const asked = await strike(
        request.server.rateStore,
        'rewind-rebuild',
        board,
        REBUILD_COOLDOWN_MS,
      );
      if (asked > 1) return 'cooling_down';
      return await askSnapshotRebuild(db, job);
    } catch (error) {
      request.log.warn({ err: error }, 'rewind: snapshot rebuild not asked');
      return 'cooling_down';
    }
  };
}

/**
 * A board the reader may read now (`board-access.ts`), or the same 404 as
 * one that does not exist: another workspace's, a private one they are not
 * on, or none at all.
 */
async function readableBoard(db: Executor, workspaceId: string, boardId: string, viewerId: string) {
  if (!isUuid(boardId) || !(await mayReadBoard(db, workspaceId, boardId, viewerId))) {
    throw ApiError.notFound('Project not found');
  }
  const [board] = await db
    .select({
      id: projects.id,
      key: projects.key,
      name: projects.name,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(and(eq(projects.id, boardId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  if (!board) throw ApiError.notFound('Project not found');
  return board;
}

/**
 * Rewind (R4): a board as it was at a past moment, and its timeline's
 * ticks. Read by anyone who may read the board now, guests included, as
 * they read the board itself; only the board's own issues and events, so
 * nothing of another board, and never a direct message. Where in the
 * workspace's trail it lies is told only to readers of the audit trail.
 * Nothing is written, but a request to rebuild a snapshot that failed its
 * checks, once an hour per board at most.
 */
export async function rewindRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const rewinds = rateLimit({
    name: 'project-rewind',
    limit: REWINDS_PER_MINUTE,
    windowMs: 60_000,
  });
  const timelines = rateLimit({
    name: 'project-rewind-changes',
    limit: TIMELINES_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['projects.rewind'],
    { preHandler: [requireAuth, rewinds, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId }, query }) => {
      const { workspaceId, role } = currentMembership(request);
      const { createdAt: _made, ...board } = await readableBoard(
        db,
        workspaceId,
        projectId,
        currentUser(request).id,
      );
      // A moment still ahead is shown as now: the trail has nothing after it.
      const now = new Date();
      const asked = new Date(query.at);
      return rewindBoardAt(db, workspaceId, board, asked > now ? now : asked, {
        auditReader: can(role, 'audit:read'),
        askRebuild: rebuildAsker(db, request),
      });
    },
  );

  serve(
    app,
    contracts['projects.rewindChanges'],
    { preHandler: [requireAuth, timelines, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const board = await readableBoard(db, workspaceId, projectId, currentUser(request).id);
      const from = query.from ? new Date(query.from) : board.createdAt;
      const to = query.to ? new Date(query.to) : new Date();
      const days = await boardChangesPerDay(db, { workspaceId, boardId: board.id, from, to });
      // Rewind reads its whole timeline as it opens: that is the use counted
      // (X5), and a period moved later is not.
      if (!query.from && !query.to) await countUse(db, request, workspaceId, 'rewind.opened');
      return { from, to, days };
    },
  );
}
