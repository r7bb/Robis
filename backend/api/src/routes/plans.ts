import {
  type Database,
  holdLock,
  issueBlocks,
  issues,
  pgErrorCode,
  projectRowVisibleTo,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  contracts,
  createIssueSchema,
  isUuid,
  type PlanCreateRequest,
  planEstimateMinutes,
  planOrder,
  positionBetween,
} from '@robis/shared';
import { and, asc, eq, ne } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import type { PlanClient } from '../planner.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { assertAssignable } from './issue-writes.ts';
import { fileIssue } from './issues.ts';

/** Drafts a person may ask for in a minute: each answer to a question is one. */
const DRAFTS_PER_MINUTE = 30;
/** Plans a person may file in a minute: each brings up to 80 issues. */
const CREATES_PER_MINUTE = 3;

type CreateBody = PlanCreateRequest;
type PlanTask = CreateBody['tasks'][number];

/** People in the app only: an agent or a token files issues one at a time. */
function assertPerson(request: FastifyRequest) {
  const user = currentUser(request);
  if (user.kind !== 'human' || request.personalToken || request.agentToken) {
    throw ApiError.forbidden('Only a person in the app plans a project');
  }
  return user;
}

async function assertAllAssignable(db: Database | Tx, workspaceId: string, ids: Iterable<string>) {
  for (const id of new Set(ids)) await assertAssignable(db, workspaceId, id);
}

/** A second copy of a plan already filed: its parent's id is taken. */
const UNIQUE_VIOLATION = '23505';

/** Live updates are a courtesy: the plan is filed whether or not they go out. */
async function announce(
  db: Database,
  request: FastifyRequest,
  event: { workspaceId: string; projectId: string; actorId: string },
  ids: string[],
) {
  const sent = await Promise.allSettled(
    ids.map((issueId) => publishEvent(db, { type: 'issue.created', ...event, issueId })),
  );
  const failed = sent.filter((result) => result.status === 'rejected').length;
  if (failed)
    request.log.warn({ failed, of: ids.length }, 'plan: some live updates did not go out');
}

/** The tasks in an order they can be filed in, or why not. */
function orderOf(tasks: readonly PlanTask[]): string[] {
  const order = planOrder(tasks);
  if (order.ok) return order.order;
  const keys = order.keys.slice(0, 5).join(', ');
  if (order.problem === 'loop') {
    throw ApiError.badRequest(`These tasks wait for each other in a loop: ${keys}`, 'plan_loop');
  }
  if (order.problem === 'repeat') {
    throw ApiError.badRequest(`Two tasks share a key: ${keys}`, 'plan_repeat');
  }
  throw ApiError.badRequest(`These tasks wait for one not in the plan: ${keys}`, 'plan_unknown');
}

/** The board, locked for its issue tree, if it is in this workspace and open. */
async function openBoard(tx: Tx, workspaceId: string, projectId: string, viewerId: string) {
  const [board] = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.workspaceId, workspaceId),
        eq(projects.archived, false),
        // A private board they are not on is not there to plan onto.
        projectRowVisibleTo(viewerId),
      ),
    );
  if (!board) throw ApiError.notFound('Project not found');
  await holdLock(tx, `issue-tree:${board.id}`);
  return board;
}

type Filed = { planKey: string; id: string; key: string; title: string };

/** The board's top card before the plan goes in, so the plan can sit above it. */
async function topOf(tx: Tx, projectId: string, besides: string): Promise<string | null> {
  const [first] = await tx
    .select({ position: issues.position })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), ne(issues.id, besides)))
    .orderBy(asc(issues.position))
    .limit(1);
  return first?.position ?? null;
}

/**
 * The parent, then the tasks as its sub-issues in the plan's order, so
 * their keys and the parent's list of them read first to last. Each new
 * issue lands on top of the board; the tasks are then stacked under the
 * parent in order, above what was there before, so the board reads the
 * same way. Only the parent tells the board's watchers; the tasks arrive
 * with it.
 */
async function fileAll(
  tx: Tx,
  request: FastifyRequest,
  body: CreateBody,
  projectId: string,
  order: string[],
) {
  const { workspaceId } = currentMembership(request);
  const user = currentUser(request);
  const actor = auditActor(request);
  const file = (input: Record<string, unknown>, quiet: boolean) =>
    fileIssue(tx, actor, {
      user,
      workspaceId,
      projectId,
      input: createIssueSchema.parse(input),
      quiet,
    });
  const parent = await file(
    { id: body.planId, title: body.title, description: body.description, dueOn: body.dueOn },
    false,
  );
  // Read after the parent is filed: filing it took the board's issue
  // counter, so no other card can land on top while the tasks are stacked.
  const below = await topOf(tx, projectId, parent.id);
  const byKey = new Map(body.tasks.map((task) => [task.key, task]));
  const filed = new Map<string, Filed>();
  let above = parent.position;
  for (const key of order) {
    const task = byKey.get(key) as PlanTask;
    const issue = await file(
      {
        title: task.title,
        description: task.note,
        parentId: parent.id,
        assigneeId: task.assigneeId ?? null,
        estimateMinutes: task.days ? planEstimateMinutes(task.days) : null,
        dueOn: task.dueOn,
      },
      true,
    );
    above = positionBetween(above, below);
    await tx.update(issues).set({ position: above }).where(eq(issues.id, issue.id));
    filed.set(key, { planKey: key, id: issue.id, key: issue.key, title: issue.title });
  }
  return { parent, filed };
}

/** The blocked-by links between the new issues, recorded but not announced. */
async function linkAll(
  tx: Tx,
  request: FastifyRequest,
  tasks: readonly PlanTask[],
  filed: Map<string, Filed>,
) {
  const { workspaceId } = currentMembership(request);
  const user = currentUser(request);
  const rows = tasks.flatMap((task) =>
    (task.waitsFor ?? []).map((on) => ({
      blockerId: (filed.get(on) as Filed).id,
      blockedId: (filed.get(task.key) as Filed).id,
      workspaceId,
      createdBy: user.id,
    })),
  );
  if (!rows.length) return 0;
  // The workspace's links lock, as one link at a time takes. The issues are
  // new, so no other link can reach them and the plan's own order rules out
  // a loop; no "blocked" notice either, as nobody has started anything.
  await holdLock(tx, `blocks:${workspaceId}`);
  const added = await tx.insert(issueBlocks).values(rows).onConflictDoNothing().returning();
  for (const row of added) {
    await recordAudit(tx, auditActor(request), {
      workspaceId,
      entityType: 'issue',
      entityId: row.blockedId,
      eventType: 'issue.blocker_added',
      payload: { blockerId: row.blockerId },
    });
  }
  return added.length;
}

/**
 * Project plans: a draft from the ML service's planner, and filing an
 * edited draft on a board in one transaction, so a plan goes in whole or
 * not at all.
 */
export async function planRoutes(
  app: FastifyInstance,
  opts: { db: Database; planner: PlanClient },
) {
  const { db, planner } = opts;

  serve(
    app,
    contracts['plans.draft'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'issue:create'),
        rateLimit({ name: 'plan-drafts', limit: DRAFTS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      assertPerson(request);
      const people = body.people ?? [];
      if (new Set(people.map((p) => p.userId)).size !== people.length) {
        throw ApiError.badRequest('Each person is on a plan once', 'plan_repeat');
      }
      await assertAllAssignable(
        db,
        workspaceId,
        people.map((p) => p.userId),
      );
      const result = await planner.plan(
        {
          description: body.description,
          platform: body.platform ?? null,
          answers: body.answers,
          people: people.map((p) => ({ id: p.userId, roles: p.roles })),
          extras: body.extras ?? [],
        },
        { requestId: request.id },
      );
      if (result.kind === 'refused') {
        throw ApiError.badRequest('The planner could not read that request', 'plan_refused');
      }
      if (result.kind === 'unavailable') {
        throw new ApiError(503, 'planner_unavailable', 'The planner is not answering. Try again.');
      }
      return result.plan;
    },
  );

  serve(
    app,
    contracts['plans.create'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'issue:create'),
        rateLimit({ name: 'plan-creates', limit: CREATES_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = assertPerson(request);
      if (!isUuid(params.projectId)) throw ApiError.notFound('Project not found');
      const order = orderOf(body.tasks);
      const assignees = body.tasks.flatMap((task) => (task.assigneeId ? [task.assigneeId] : []));

      const { parent, filed, links } = await db
        .transaction(async (tx) => {
          const board = await openBoard(tx, workspaceId, params.projectId, user.id);
          await assertAllAssignable(tx, workspaceId, assignees);
          const made = await fileAll(tx, request, body, board.id, order);
          const links = await linkAll(tx, request, body.tasks, made.filed);
          return { ...made, links };
        })
        .catch((error: unknown) => {
          // The plan's id is the parent issue's, so a plan sent twice meets
          // its own issue: as the database says it, or as fileIssue does.
          const idTaken = error instanceof ApiError && error.code === 'issue_id_taken';
          if ((pgErrorCode(error) === UNIQUE_VIOLATION || idTaken) && body.planId) {
            throw ApiError.conflict('This plan is already on the board', 'plan_filed');
          }
          throw error;
        });

      await announce(db, request, { workspaceId, projectId: params.projectId, actorId: user.id }, [
        parent.id,
        ...[...filed.values()].map((f) => f.id),
      ]);
      return {
        parent: { id: parent.id, key: parent.key, title: parent.title },
        issues: order.map((key) => filed.get(key) as Filed),
        links,
      };
    },
  );
}
