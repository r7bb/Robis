import {
  boardDependencies,
  closedStatusList,
  type Database,
  type Executor,
  holdLock,
  issues,
  milestones,
  projectRowVisibleTo,
  projects,
  projectUpdates,
  publishEvent,
  recordAudit,
} from '@robis/database';
import {
  BOARD_DEPENDENCIES_MAX,
  contracts,
  isUuid,
  milestoneDays,
  PROJECT_UPDATE_FRESH_DAYS,
  type ProjectUpdateHealth,
  wouldLoop,
} from '@robis/shared';
import { and, asc, count, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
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
import { loadProject } from './projects.ts';

const DAY_MS = 86_400_000;

/** Links made or removed a minute, per person: far past anyone planning by hand. */
const CHANGES_PER_MINUTE = 60;

/**
 * One link at a time in a workspace: two made at once could each pass the
 * loop check before the other is there, and close a loop between them.
 */
const lockKey = (workspaceId: string) => `board-dependencies:${workspaceId}`;

type Facts = {
  totalIssues: number;
  openIssues: number;
  health: ProjectUpdateHealth | null;
  healthAt: Date | null;
  nextOn: string | null;
  lastOn: string | null;
  firstOpenOn: string | null;
};

const NO_FACTS: Facts = {
  totalIssues: 0,
  openIssues: 0,
  health: null,
  healthAt: null,
  nextOn: null,
  lastOn: null,
  firstOpenOn: null,
};

/**
 * Each board's issues (out of triage, as the board list counts them), its
 * latest written health from the last thirty days, and the days its
 * milestones say: three queries for every board named, whatever their number.
 */
async function factsOf(
  db: Executor,
  workspaceId: string,
  projectIds: readonly string[],
): Promise<Map<string, Facts>> {
  if (projectIds.length === 0) return new Map();
  const ids = [...projectIds];
  const since = new Date(Date.now() - PROJECT_UPDATE_FRESH_DAYS * DAY_MS);
  const [counts, latest, marks] = await Promise.all([
    db
      .select({
        projectId: issues.projectId,
        total: count(),
        open: sql<number>`(count(*) filter (where ${issues.status} not in ${closedStatusList}))::int`,
      })
      .from(issues)
      .where(
        and(
          eq(issues.workspaceId, workspaceId),
          inArray(issues.projectId, ids),
          isNull(issues.triageEnteredAt),
        ),
      )
      .groupBy(issues.projectId),
    db
      .selectDistinctOn([projectUpdates.projectId], {
        projectId: projectUpdates.projectId,
        health: projectUpdates.health,
        createdAt: projectUpdates.createdAt,
      })
      .from(projectUpdates)
      .where(
        and(
          eq(projectUpdates.workspaceId, workspaceId),
          inArray(projectUpdates.projectId, ids),
          gte(projectUpdates.createdAt, since),
        ),
      )
      .orderBy(projectUpdates.projectId, desc(projectUpdates.createdAt)),
    // Each milestone with its counts, as the milestones line counts them.
    db
      .select({
        projectId: milestones.projectId,
        targetOn: milestones.targetOn,
        total: sql<number>`(count(${issues.id}) filter (where ${issues.status} <> 'CANCELED'))::int`,
        done: sql<number>`(count(${issues.id}) filter (where ${issues.status} = 'DONE'))::int`,
      })
      .from(milestones)
      .leftJoin(issues, and(eq(issues.milestoneId, milestones.id), isNull(issues.triageEnteredAt)))
      .where(and(eq(milestones.workspaceId, workspaceId), inArray(milestones.projectId, ids)))
      .groupBy(milestones.id),
  ]);
  const countsOf = new Map(counts.map((row) => [row.projectId, row]));
  const healthOf = new Map(latest.map((row) => [row.projectId, row]));
  return new Map(
    ids.map((id) => [
      id,
      {
        totalIssues: countsOf.get(id)?.total ?? 0,
        openIssues: countsOf.get(id)?.open ?? 0,
        health: healthOf.get(id)?.health ?? null,
        healthAt: healthOf.get(id)?.createdAt ?? null,
        ...milestoneDays(marks.filter((mark) => mark.projectId === id)),
      },
    ]),
  );
}

const LINKED = {
  id: projects.id,
  key: projects.key,
  name: projects.name,
  archived: projects.archived,
};

/**
 * The boards on the far end of a board's links, one way round, by name; a
 * private board the viewer is not on is left out.
 */
function linkedTo(
  db: Executor,
  workspaceId: string,
  projectId: string,
  side: 'waitsOn' | 'holdingUp',
  viewerId: string,
) {
  const [self, other] =
    side === 'waitsOn'
      ? [boardDependencies.blockedProjectId, boardDependencies.blockerProjectId]
      : [boardDependencies.blockerProjectId, boardDependencies.blockedProjectId];
  return db
    .select(LINKED)
    .from(boardDependencies)
    .innerJoin(
      projects,
      and(eq(projects.id, other), eq(projects.workspaceId, boardDependencies.workspaceId)),
    )
    .where(
      and(
        eq(boardDependencies.workspaceId, workspaceId),
        eq(self, projectId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .orderBy(sql`lower(${projects.name})`, asc(projects.id));
}

/** What a board waits on and holds up, each with how it is going, and its own next day. */
async function dependenciesOf(
  db: Executor,
  workspaceId: string,
  projectId: string,
  viewerId: string,
) {
  const [waitsOn, holdingUp] = await Promise.all([
    linkedTo(db, workspaceId, projectId, 'waitsOn', viewerId),
    linkedTo(db, workspaceId, projectId, 'holdingUp', viewerId),
  ]);
  const facts = await factsOf(db, workspaceId, [
    ...new Set([projectId, ...waitsOn.map((b) => b.id), ...holdingUp.map((b) => b.id)]),
  ]);
  const withFacts = (board: (typeof waitsOn)[number]) => {
    const known = facts.get(board.id) ?? NO_FACTS;
    return {
      ...board,
      totalIssues: known.totalIssues,
      openIssues: known.openIssues,
      health: known.health,
      healthAt: known.healthAt,
      lastOn: known.lastOn,
      firstOpenOn: known.firstOpenOn,
    };
  };
  return {
    nextOn: facts.get(projectId)?.nextOn ?? null,
    waitsOn: waitsOn.map(withFacts),
    holdingUp: holdingUp.map(withFacts),
  };
}

/**
 * Board dependencies: one board waiting on another in the same workspace.
 * Read by anyone who may read the boards; added and removed by anyone who
 * may change a board. A board never waits on itself, and a link that would
 * close a loop (A waits on B, which waits on A, however far round) is
 * refused, so "what does it wait on" always has an end. Archived boards
 * may be linked; the page says they are archived.
 */
export async function boardDependencyRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'board-dependencies',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });

  async function changed(request: FastifyRequest, blockerId: string, blockedId: string) {
    const { workspaceId } = currentMembership(request);
    await publishEvent(db, {
      type: 'dependency.changed',
      workspaceId,
      blockerId,
      blockedId,
      actorId: currentUser(request).id,
    });
  }

  serve(
    app,
    contracts['boardDependencies.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return dependenciesOf(db, workspaceId, project.id, currentUser(request).id);
    },
  );

  serve(
    app,
    contracts['boardDependencies.add'],
    { preHandler: [requireAuth, limited, requireMembership(db, 'project:update')] },
    async (request, { params: { projectId }, body: { blockerId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      // Another workspace's board is not found, as one that does not exist.
      const blocker = await loadProject(db, workspaceId, blockerId, currentUser(request).id);
      if (blocker.id === project.id) {
        throw ApiError.badRequest('A board cannot wait on itself', 'self');
      }
      const added = await db.transaction(async (tx) => {
        await holdLock(tx, lockKey(workspaceId));
        const links = await tx
          .select({
            blockerId: boardDependencies.blockerProjectId,
            blockedId: boardDependencies.blockedProjectId,
          })
          .from(boardDependencies)
          .where(eq(boardDependencies.workspaceId, workspaceId));
        const already = links.some(
          (link) => link.blockerId === blocker.id && link.blockedId === project.id,
        );
        if (already) return false;
        if (wouldLoop(links, blocker.id, project.id)) {
          throw ApiError.conflict(
            'That would make a loop: that board already waits on this one',
            'dependency_loop',
          );
        }
        const waiting = links.filter((link) => link.blockedId === project.id).length;
        if (waiting >= BOARD_DEPENDENCIES_MAX) {
          throw ApiError.conflict(
            `A board waits on at most ${BOARD_DEPENDENCIES_MAX} others`,
            'too_many',
          );
        }
        await tx.insert(boardDependencies).values({
          workspaceId,
          blockerProjectId: blocker.id,
          blockedProjectId: project.id,
          createdBy: currentUser(request).id,
        });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: project.id,
          eventType: 'project.dependency_added',
          payload: { blockerId: blocker.id, blocker: blocker.name, blocked: project.name },
        });
        return true;
      });
      if (added) await changed(request, blocker.id, project.id);
      return dependenciesOf(db, workspaceId, project.id, currentUser(request).id);
    },
  );

  serve(
    app,
    contracts['boardDependencies.remove'],
    { preHandler: [requireAuth, limited, requireMembership(db, 'project:update')] },
    async (request, { params: { projectId, otherId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      if (!isUuid(otherId)) throw ApiError.notFound('Board not found');
      const gone = await db.transaction(async (tx) => {
        const [removed] = await tx
          .delete(boardDependencies)
          .where(
            and(
              eq(boardDependencies.workspaceId, workspaceId),
              or(
                and(
                  eq(boardDependencies.blockerProjectId, otherId),
                  eq(boardDependencies.blockedProjectId, project.id),
                ),
                and(
                  eq(boardDependencies.blockerProjectId, project.id),
                  eq(boardDependencies.blockedProjectId, otherId),
                ),
              ),
            ),
          )
          .returning({
            blockerId: boardDependencies.blockerProjectId,
            blockedId: boardDependencies.blockedProjectId,
          });
        if (!removed) return null;
        const [other] = await tx
          .select({ name: projects.name })
          .from(projects)
          .where(and(eq(projects.id, otherId), eq(projects.workspaceId, workspaceId)));
        const waits = removed.blockedId === project.id;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: removed.blockedId,
          eventType: 'project.dependency_removed',
          payload: {
            blockerId: removed.blockerId,
            blocker: waits ? (other?.name ?? null) : project.name,
            blocked: waits ? project.name : (other?.name ?? null),
          },
        });
        return removed;
      });
      if (gone) await changed(request, gone.blockerId, gone.blockedId);
      return dependenciesOf(db, workspaceId, project.id, currentUser(request).id);
    },
  );
}
