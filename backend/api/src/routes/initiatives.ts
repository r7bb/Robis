import {
  boardDependencies,
  boardVisibleTo,
  closedStatusList,
  type Database,
  type Executor,
  holdLock,
  initiativeProjects,
  initiatives,
  issues,
  mayReadBoard,
  memberNow,
  projectRowVisibleTo,
  projects,
  projectUpdates,
  recordAudit,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  type BoardStanding,
  contracts,
  emptyRollUp,
  INITIATIVE_PROJECTS_MAX,
  INITIATIVES_MAX,
  isFinished,
  isUuid,
  PROJECT_UPDATE_FRESH_DAYS,
  rollUpInitiatives,
} from '@robis/shared';
import { and, asc, count, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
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
import { loadProject } from './projects.ts';

const DAY_MS = 86_400_000;

/** Changes to one workspace's initiatives and their boards, one at a time. */
const lockKey = (workspaceId: string) => `initiatives:${workspaceId}`;

/** An initiative as kept, with its owner's name: the part of the answer not worked out. */
const INITIATIVE_ROW = {
  id: initiatives.id,
  name: initiatives.name,
  description: initiatives.description,
  ownerId: initiatives.ownerId,
  ownerName: users.name,
  targetOn: initiatives.targetOn,
  status: initiatives.status,
  createdAt: initiatives.createdAt,
  updatedAt: initiatives.updatedAt,
};

/** A board's standing with when its health was said, as the detail shows it. */
type Standing = BoardStanding & { healthAt: Date | null };

/**
 * Each board's issues, closed out of all, and its latest written health
 * from the last thirty days: two queries for every board named, whatever
 * their number. Issues waiting in triage are not on a board yet, so are
 * not counted, as the board list counts them.
 */
async function standingsOf(
  db: Executor,
  workspaceId: string,
  projectIds: readonly string[],
): Promise<Map<string, Standing>> {
  if (projectIds.length === 0) return new Map();
  const ids = [...projectIds];
  const counts = await db
    .select({
      projectId: issues.projectId,
      total: count(),
      closed: sql<number>`(count(*) filter (where ${issues.status} in ${closedStatusList}))::int`,
    })
    .from(issues)
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        inArray(issues.projectId, ids),
        isNull(issues.triageEnteredAt),
      ),
    )
    .groupBy(issues.projectId);
  const since = new Date(Date.now() - PROJECT_UPDATE_FRESH_DAYS * DAY_MS);
  const latest = await db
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
    .orderBy(projectUpdates.projectId, desc(projectUpdates.createdAt));
  const countsOf = new Map(counts.map((row) => [row.projectId, row]));
  const healthOf = new Map(latest.map((row) => [row.projectId, row]));
  return new Map(
    ids.map((id) => [
      id,
      {
        issuesTotal: countsOf.get(id)?.total ?? 0,
        issuesClosed: countsOf.get(id)?.closed ?? 0,
        health: healthOf.get(id)?.health ?? null,
        healthAt: healthOf.get(id)?.createdAt ?? null,
      },
    ]),
  );
}

/**
 * The workspace's initiatives with their numbers, or only the one named:
 * the initiatives, their links to boards, and the boards' standings, each
 * read once for all of them.
 */
async function initiativesWithNumbers(
  db: Executor,
  workspaceId: string,
  viewerId: string,
  onlyId?: string,
) {
  return (await withStandings(db, workspaceId, viewerId, onlyId)).initiatives;
}

/**
 * As initiativesWithNumbers, with the boards' standings it read, for reuse.
 * Only boards the viewer may read count: a private board they are not on
 * is left out of every number (board-access.ts).
 */
async function withStandings(db: Executor, workspaceId: string, viewerId: string, onlyId?: string) {
  const mine = eq(initiatives.workspaceId, workspaceId);
  const rows = await db
    .select(INITIATIVE_ROW)
    .from(initiatives)
    .leftJoin(users, eq(users.id, initiatives.ownerId))
    .where(onlyId ? and(mine, eq(initiatives.id, onlyId)) : mine)
    .orderBy(sql`lower(${initiatives.name})`, asc(initiatives.id));
  if (rows.length === 0) return { initiatives: [], standings: new Map() as Standings };
  const linkScope = and(
    eq(initiativeProjects.workspaceId, workspaceId),
    boardVisibleTo(viewerId, initiativeProjects.projectId),
  );
  const links = await db
    .select({
      initiativeId: initiativeProjects.initiativeId,
      projectId: initiativeProjects.projectId,
    })
    .from(initiativeProjects)
    .where(onlyId ? and(linkScope, eq(initiativeProjects.initiativeId, onlyId)) : linkScope);
  const standings = await standingsOf(db, workspaceId, [
    ...new Set(links.map((link) => link.projectId)),
  ]);
  const rolled = rollUpInitiatives(
    rows.map((row) => row.id),
    links,
    standings,
  );
  return {
    initiatives: rows.map((row) => ({ ...row, ...(rolled.get(row.id) ?? emptyRollUp()) })),
    standings,
  };
}

type Standings = Awaited<ReturnType<typeof standingsOf>>;

/** One initiative with its boards, each with its own numbers, by name. */
async function initiativeDetail(
  db: Executor,
  workspaceId: string,
  viewerId: string,
  initiativeId: string,
) {
  const {
    initiatives: [initiative],
    standings,
  } = await withStandings(db, workspaceId, viewerId, initiativeId);
  if (!initiative) throw ApiError.notFound('Initiative not found');
  const boards = await db
    .select({
      id: projects.id,
      key: projects.key,
      name: projects.name,
      archived: projects.archived,
    })
    .from(initiativeProjects)
    .innerJoin(projects, eq(projects.id, initiativeProjects.projectId))
    .where(
      and(
        eq(initiativeProjects.initiativeId, initiativeId),
        eq(initiativeProjects.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .orderBy(sql`lower(${projects.name})`, asc(projects.id));
  const waiting = await unfinishedBlockers(
    db,
    workspaceId,
    viewerId,
    boards.map((board) => board.id),
  );
  return {
    initiative,
    projects: boards.map((board) => {
      const standing = standings.get(board.id);
      return {
        ...board,
        issuesTotal: standing?.issuesTotal ?? 0,
        issuesClosed: standing?.issuesClosed ?? 0,
        health: standing?.health ?? null,
        healthAt: standing?.healthAt ?? null,
        waitsOn: waiting.get(board.id) ?? [],
      };
    }),
  };
}

/**
 * For each board named, the boards it waits on that are not finished:
 * not archived, and with no issues yet or some still open. Two queries
 * for every board named, whatever their number.
 */
async function unfinishedBlockers(
  db: Executor,
  workspaceId: string,
  viewerId: string,
  projectIds: readonly string[],
): Promise<Map<string, { id: string; name: string }[]>> {
  if (projectIds.length === 0) return new Map();
  const links = await db
    .select({
      blockedId: boardDependencies.blockedProjectId,
      id: projects.id,
      name: projects.name,
      archived: projects.archived,
    })
    .from(boardDependencies)
    .innerJoin(projects, eq(projects.id, boardDependencies.blockerProjectId))
    .where(
      and(
        eq(boardDependencies.workspaceId, workspaceId),
        eq(projects.workspaceId, workspaceId),
        inArray(boardDependencies.blockedProjectId, [...projectIds]),
        projectRowVisibleTo(viewerId),
      ),
    )
    .orderBy(sql`lower(${projects.name})`, asc(projects.id));
  const standings = await standingsOf(db, workspaceId, [...new Set(links.map((l) => l.id))]);
  const open = links.filter((link) => {
    const standing = standings.get(link.id);
    const total = standing?.issuesTotal ?? 0;
    const openIssues = total - (standing?.issuesClosed ?? 0);
    return !isFinished({ archived: link.archived, totalIssues: total, openIssues });
  });
  return open.reduce(
    (byBoard, link) =>
      new Map(byBoard).set(link.blockedId, [
        ...(byBoard.get(link.blockedId) ?? []),
        { id: link.id, name: link.name },
      ]),
    new Map<string, { id: string; name: string }[]>(),
  );
}

/** An owner must be a person in this workspace: not an agent, not a stranger. */
async function checkOwner(db: Executor, workspaceId: string, ownerId: string | null | undefined) {
  if (!ownerId) return;
  const [person] = await db
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, ownerId),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  if (!person) {
    throw ApiError.badRequest('The owner must be a person in this workspace', 'bad_owner');
  }
}

/** This workspace's initiative, or a 404 for one elsewhere or nowhere. */
async function initiativeIn(db: Executor, workspaceId: string, initiativeId: string) {
  if (!isUuid(initiativeId)) throw ApiError.notFound('Initiative not found');
  const [row] = await db
    .select({ id: initiatives.id, name: initiatives.name, status: initiatives.status })
    .from(initiatives)
    .where(and(eq(initiatives.id, initiativeId), eq(initiatives.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Initiative not found');
  return row;
}

const about = (workspaceId: string, initiativeId: string) => ({
  workspaceId,
  entityType: 'initiative',
  entityId: initiativeId,
});

/**
 * Initiatives: a named goal over several boards, with their progress and
 * health together. Read by anyone who may read the boards; made, changed
 * and removed by anyone who may make or change a board. Descriptions are
 * never put in the audit trail, only that one changed.
 */
export async function initiativeRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['initiatives.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => ({
      initiatives: await initiativesWithNumbers(
        db,
        currentMembership(request).workspaceId,
        currentUser(request).id,
      ),
    }),
  );

  serve(
    app,
    contracts['initiatives.get'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { initiativeId } }) => {
      const { workspaceId } = currentMembership(request);
      const initiative = await initiativeIn(db, workspaceId, initiativeId);
      return initiativeDetail(db, workspaceId, currentUser(request).id, initiative.id);
    },
  );

  serve(
    app,
    contracts['initiatives.create'],
    { preHandler: [requireAuth, requireMembership(db, 'project:create')] },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const id = await db.transaction(async (tx) => {
        // One at a time per workspace, so two made at once cannot both pass the count.
        await holdLock(tx, lockKey(workspaceId));
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(initiatives)
          .where(eq(initiatives.workspaceId, workspaceId));
        if (n >= INITIATIVES_MAX) {
          throw ApiError.conflict(
            `A workspace keeps at most ${INITIATIVES_MAX} initiatives`,
            'too_many',
          );
        }
        await checkOwner(tx, workspaceId, body.ownerId);
        const [made] = await tx
          .insert(initiatives)
          .values({
            workspaceId,
            name: body.name,
            description: body.description ?? null,
            ownerId: body.ownerId ?? null,
            targetOn: body.targetOn ?? null,
            status: body.status ?? 'active',
            createdBy: currentUser(request).id,
          })
          .returning({ id: initiatives.id });
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, made!.id),
          eventType: 'initiative.created',
          payload: { name: body.name },
        });
        return made!.id;
      });
      const [initiative] = await initiativesWithNumbers(
        db,
        workspaceId,
        currentUser(request).id,
        id,
      );
      if (!initiative) throw ApiError.notFound('Initiative not found');
      return { initiative };
    },
  );

  serve(
    app,
    contracts['initiatives.update'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { initiativeId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const before = await initiativeIn(db, workspaceId, initiativeId);
      await checkOwner(db, workspaceId, body.ownerId);
      const fields = Object.keys(body).sort();
      await db.transaction(async (tx) => {
        const [changed] = await tx
          .update(initiatives)
          .set({ ...body, updatedAt: new Date() })
          .where(and(eq(initiatives.id, before.id), eq(initiatives.workspaceId, workspaceId)))
          .returning({ id: initiatives.id });
        // Deleted by someone else in the moment between: nothing to record.
        if (!changed) throw ApiError.notFound('Initiative not found');
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, before.id),
          eventType: 'initiative.updated',
          // Which fields, and the name and status as they now are; never the description.
          payload: {
            name: body.name ?? before.name,
            ...(body.name !== undefined && body.name !== before.name ? { from: before.name } : {}),
            ...(body.status !== undefined && body.status !== before.status
              ? { status: body.status }
              : {}),
            fields,
          },
        });
      });
      const [initiative] = await initiativesWithNumbers(
        db,
        workspaceId,
        currentUser(request).id,
        before.id,
      );
      // Deleted by someone else in the moment between.
      if (!initiative) throw ApiError.notFound('Initiative not found');
      return { initiative };
    },
  );

  serve(
    app,
    contracts['initiatives.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { initiativeId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(initiativeId)) throw ApiError.notFound('Initiative not found');
      await db.transaction(async (tx) => {
        const [gone] = await tx
          .delete(initiatives)
          .where(and(eq(initiatives.id, initiativeId), eq(initiatives.workspaceId, workspaceId)))
          .returning({ name: initiatives.name });
        if (!gone) throw ApiError.notFound('Initiative not found');
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, initiativeId),
          eventType: 'initiative.deleted',
          payload: { name: gone.name },
        });
      });
      return undefined;
    },
  );

  serve(
    app,
    contracts['initiatives.addProject'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { initiativeId }, body: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const initiative = await initiativeIn(db, workspaceId, initiativeId);
      await db.transaction(async (tx) => {
        await holdLock(tx, lockKey(workspaceId));
        // Scoped to this workspace, and read under the lock: another's board,
        // or one deleted a moment ago, is not found here.
        const project = await loadProject(tx, workspaceId, projectId, currentUser(request).id);
        const pair = and(
          eq(initiativeProjects.initiativeId, initiative.id),
          eq(initiativeProjects.projectId, project.id),
        );
        const [existing] = await tx
          .select({ projectId: initiativeProjects.projectId })
          .from(initiativeProjects)
          .where(pair);
        if (existing) return;
        await addLink(tx, request, { workspaceId, initiativeId: initiative.id, project });
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, initiative.id),
          eventType: 'initiative.project_added',
          payload: { name: initiative.name, projectId: project.id, projectName: project.name },
        });
      });
      return initiativeDetail(db, workspaceId, currentUser(request).id, initiative.id);
    },
  );

  serve(
    app,
    contracts['initiatives.removeProject'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { initiativeId, projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const initiative = await initiativeIn(db, workspaceId, initiativeId);
      if (!isUuid(projectId)) throw ApiError.notFound('Project not found');
      // A private board someone is not on is not there to take off.
      if (!(await mayReadBoard(db, workspaceId, projectId, currentUser(request).id))) {
        throw ApiError.notFound('Project not found');
      }
      await db.transaction(async (tx) => {
        const [gone] = await tx
          .delete(initiativeProjects)
          .where(
            and(
              eq(initiativeProjects.initiativeId, initiative.id),
              eq(initiativeProjects.projectId, projectId),
              eq(initiativeProjects.workspaceId, workspaceId),
            ),
          )
          .returning({ projectId: initiativeProjects.projectId });
        if (!gone) return;
        const [project] = await tx
          .select({ name: projects.name })
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, initiative.id),
          eventType: 'initiative.project_removed',
          payload: { name: initiative.name, projectId, projectName: project?.name ?? null },
        });
      });
      return initiativeDetail(db, workspaceId, currentUser(request).id, initiative.id);
    },
  );
}

/** Put a board under an initiative, if it has room for one more. */
async function addLink(
  tx: Executor,
  request: FastifyRequest,
  link: { workspaceId: string; initiativeId: string; project: { id: string } },
) {
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(initiativeProjects)
    .where(eq(initiativeProjects.initiativeId, link.initiativeId));
  if (n >= INITIATIVE_PROJECTS_MAX) {
    throw ApiError.conflict(
      `An initiative groups at most ${INITIATIVE_PROJECTS_MAX} boards`,
      'too_many',
    );
  }
  await tx.insert(initiativeProjects).values({
    initiativeId: link.initiativeId,
    projectId: link.project.id,
    workspaceId: link.workspaceId,
    createdBy: currentUser(request).id,
  });
}
