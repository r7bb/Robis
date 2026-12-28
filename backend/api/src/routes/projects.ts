import {
  type AuditActor,
  attachments,
  boardTemplates,
  closedStatusList,
  type Database,
  type Executor,
  issues,
  projectMembers,
  projectRowVisibleTo,
  projects,
  publishEvent,
  queueAttachmentPurge,
  recordAudit,
  rememberPrivateBoard,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  autoCloseSinceFor,
  autoCloseTakesOlder,
  type CreateProjectInput,
  contracts,
  deriveProjectKey,
  ISSUE_PRIORITIES,
  type IssuePriority,
  isReservedProjectKey,
  isUuid,
  setsApproval,
  TEMPLATE_DETAILS,
  type UpdateProjectInput,
} from '@robis/shared';
import { and, count, eq, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  cycleSettingsFor,
  cyclesMadeOnSave,
  tellBoardOfCycles,
  touchesCycles,
} from '../cycles/auto-settings.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { ableApprover } from '../workflows/approvers.ts';
import { fileIssue } from './issues.ts';
import { labelsStillHere, replaceLabels } from './labels.ts';
import { decidesTriage } from './triage-rules.ts';

/** Issues freed from triage that each get an event of their own. */
const RELEASED_EVENTS_MAX = 20;

/** New boards a person may make in a minute, templates' issues and all. */
const BOARDS_PER_MINUTE = 20;

/**
 * A change to a board as it is saved: a triage rota checked and started
 * this week, and automatic cycles given their zone and first day.
 */
async function changesFor(
  db: Executor,
  workspaceId: string,
  before: typeof projects.$inferSelect,
  input: UpdateProjectInput,
  now: Date,
) {
  const { autoCloseOlderToo, ...columns } = input;
  return {
    ...columns,
    ...(input.triageRota
      ? {
          triageRota: await rotaOf(db, workspaceId, input.triageRota),
          // A new rota starts with its first person this week.
          triageRotaFrom: now.toISOString().slice(0, 10),
        }
      : {}),
    ...(input.approverIds
      ? { approverIds: await approversGiven(db, workspaceId, input.approverIds) }
      : {}),
    ...(touchesCycles(input) ? await cycleSettingsFor(db, before, input, now) : {}),
    ...autoCloseSinceFor(
      before.autoCloseAfterDays,
      input.autoCloseAfterDays,
      now,
      autoCloseOlderToo,
    ),
  };
}

/**
 * A triage rota as given, each person once, in order: only people in the
 * workspace may be on it; anyone else (an agent, a stranger) is refused.
 */
async function rotaOf(db: Executor, workspaceId: string, rota: readonly string[]) {
  const wanted = [...new Set(rota.map((id) => id.toLowerCase()))];
  if (wanted.length === 0) return [];
  const people = await db
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, wanted),
        eq(users.kind, 'human'),
        // A guest cannot decide triage, so a week of watching it is not theirs.
        ne(workspaceMembers.role, 'GUEST'),
      ),
    );
  if (people.length !== wanted.length) {
    throw ApiError.badRequest(
      'Only members of this workspace who can decide triage can watch it',
      'bad_rota',
    );
  }
  return wanted;
}

/**
 * A board's approvers as given, each person once, in order: only people in
 * the workspace who are not guests may approve; anyone else is refused.
 */
async function approversGiven(db: Executor, workspaceId: string, given: readonly string[]) {
  const wanted = [...new Set(given.map((id) => id.toLowerCase()))];
  const able = await Promise.all(wanted.map((id) => ableApprover(db, workspaceId, id)));
  if (able.some((person) => person === null)) {
    throw ApiError.badRequest(
      'Only a member of this workspace who is not a guest may approve',
      'bad_approver',
    );
  }
  return wanted;
}

/**
 * Load a board, scoped to the workspace from the path and to who is asking.
 *
 * The `workspaceId` predicate is the tenant boundary: without it, a member of
 * workspace A could read a project in workspace B by pasting its id into a URL
 * whose `:workspaceId` they legitimately belong to. `viewerId` is the second
 * one: a private board someone is not on is the same 404 as one that is not
 * there (`board-access.ts`), whatever their role.
 */
export async function loadProject(
  db: Executor,
  workspaceId: string,
  projectId: string,
  viewerId: string,
) {
  if (!isUuid(projectId)) throw ApiError.notFound('Project not found');

  const [project] = await db
    .select()
    .from(projects)
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .limit(1);

  if (!project) throw ApiError.notFound('Project not found');
  return { ...project, autoCloseOlderToo: autoCloseTakesOlder(project.autoCloseSince) };
}

async function availableKey(db: Executor, workspaceId: string, base: string): Promise<string> {
  for (let suffix = 1; suffix <= 50; suffix++) {
    const candidate = suffix === 1 ? base : `${base}${suffix}`;
    // A reserved key is passed over as a taken one is: `Decisions` becomes DEC2.
    if (isReservedProjectKey(candidate)) continue;
    const [taken] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, candidate)))
      .limit(1);

    if (!taken) return candidate;
  }

  throw ApiError.conflict(
    'Could not derive a unique project key; please supply one',
    'key_exhausted',
  );
}

/**
 * Make a project, audited, with a template's starter issues if one is
 * named (C5). Shared by the create route and the demo workspace.
 */
export async function insertProject(
  tx: Tx,
  actor: AuditActor,
  {
    workspaceId,
    user,
    input,
  }: {
    workspaceId: string;
    user: { id: string; kind: string };
    input: CreateProjectInput;
  },
) {
  const key = input.key ?? (await availableKey(tx, workspaceId, deriveProjectKey(input.name)));
  const saved = input.boardTemplateId
    ? await savedTemplate(tx, workspaceId, input.boardTemplateId)
    : null;

  const [created] = await tx
    .insert(projects)
    .values({
      workspaceId,
      key,
      name: input.name,
      description: input.description ?? null,
      private: input.private ?? false,
      createdBy: user.id,
      // Only a person sets up triage, here as on the board's own settings.
      ...(saved && decidesTriage(user) ? { triageEnabled: saved.triageEnabled } : {}),
    })
    .onConflictDoNothing({ target: [projects.workspaceId, projects.key] })
    .returning();

  if (!created) {
    throw ApiError.conflict(`Project key "${key}" is already used here`, 'key_taken');
  }

  // A board made private starts with its maker on it, or nobody could read it.
  if (created.private) {
    await tx
      .insert(projectMembers)
      .values({ projectId: created.id, userId: user.id, workspaceId, addedBy: user.id });
  }

  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'project',
    entityId: created.id,
    eventType: 'project.created',
    payload: {
      key: created.key,
      name: created.name,
      ...(created.private ? { private: true } : {}),
      ...(input.template ? { template: input.template } : {}),
      ...(saved ? { boardTemplate: saved.name } : {}),
    },
  });

  if (saved) await fileSaved(tx, actor, { user, workspaceId, projectId: created.id, saved });

  // A template's starter issues, filed as the creator, last first so the
  // board reads them in order from the top.
  if (input.template) {
    for (const starter of [...TEMPLATE_DETAILS[input.template].issues].reverse()) {
      await fileIssue(tx, actor, {
        user,
        workspaceId,
        projectId: created.id,
        input: { title: starter.title, priority: starter.priority, status: 'TODO' },
      });
    }
  }

  return created;
}

/** A board template of this workspace, held until the board made from it commits. */
async function savedTemplate(tx: Tx, workspaceId: string, templateId: string) {
  const [row] = await tx
    .select()
    .from(boardTemplates)
    .where(and(eq(boardTemplates.id, templateId), eq(boardTemplates.workspaceId, workspaceId)))
    .for('share');
  if (!row) {
    throw ApiError.badRequest(
      'That board template is not one of this workspace’s',
      'bad_board_template',
    );
  }
  return row;
}

/**
 * A saved template's issues on the new board, filed as its creator, all to
 * do, last first so the board reads them in the order they were saved; each
 * with the labels it had that the workspace still has.
 */
async function fileSaved(
  tx: Tx,
  actor: AuditActor,
  {
    user,
    workspaceId,
    projectId,
    saved,
  }: {
    user: { id: string; kind: string };
    workspaceId: string;
    projectId: string;
    saved: typeof boardTemplates.$inferSelect;
  },
) {
  // The labels the workspace still has, looked up once for the whole board.
  const still = new Set(
    await labelsStillHere(
      tx,
      workspaceId,
      [...new Set(saved.issues.flatMap((i) => i.labelIds))],
      true,
    ),
  );
  for (const issue of [...saved.issues].reverse()) {
    const filed = await fileIssue(tx, actor, {
      user,
      workspaceId,
      projectId,
      input: {
        title: issue.title,
        ...(issue.description ? { description: issue.description } : {}),
        priority: (ISSUE_PRIORITIES as readonly string[]).includes(issue.priority)
          ? (issue.priority as IssuePriority)
          : 'NONE',
        status: 'TODO',
      },
    });
    const wanted = issue.labelIds.filter((id) => still.has(id));
    if (wanted.length > 0) {
      await replaceLabels(tx, actor, { workspaceId, issueId: filed.id, wanted });
    }
  }
}

export async function projectRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['projects.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;

      // Open-issue counts come from one grouped subquery rather than a query
      // per project, so the list stays a single round trip as projects grow.
      const openCounts = db
        .select({ projectId: issues.projectId, open: count().as('open') })
        .from(issues)
        .where(
          and(
            eq(issues.workspaceId, workspaceId),
            sql`${issues.status} not in ${closedStatusList}`,
            // Waiting in triage is not on the board yet: counted apart, below.
            isNull(issues.triageEnteredAt),
          ),
        )
        .groupBy(issues.projectId)
        .as('open_counts');

      // Each inbox's undecided issues, leaving out the ones snoozed for now.
      const triageCounts = db
        .select({ projectId: issues.projectId, pending: count().as('pending') })
        .from(issues)
        .where(
          and(
            eq(issues.workspaceId, workspaceId),
            isNotNull(issues.triageEnteredAt),
            or(isNull(issues.triageSnoozedUntil), lte(issues.triageSnoozedUntil, sql`now()`)),
          ),
        )
        .groupBy(issues.projectId)
        .as('triage_counts');

      const rows = await db
        .select({
          id: projects.id,
          key: projects.key,
          name: projects.name,
          description: projects.description,
          archived: projects.archived,
          triageEnabled: projects.triageEnabled,
          triageRota: projects.triageRota,
          wipLimits: projects.wipLimits,
          closeParentWhenDone: projects.closeParentWhenDone,
          cycleWeeks: projects.cycleWeeks,
          cycleCooldownDays: projects.cycleCooldownDays,
          cycleStartsOn: projects.cycleStartsOn,
          cyclesAhead: projects.cyclesAhead,
          cycleAutoRollover: projects.cycleAutoRollover,
          cycleTimeZone: projects.cycleTimeZone,
          autoCloseAfterDays: projects.autoCloseAfterDays,
          autoCloseSince: projects.autoCloseSince,
          estimateScale: projects.estimateScale,
          resolveTargets: projects.resolveTargets,
          requireApproval: projects.requireApproval,
          approverIds: projects.approverIds,
          typeIds: projects.typeIds,
          private: projects.private,
          createdAt: projects.createdAt,
          openIssues: sql<number>`coalesce(${openCounts.open}, 0)::int`,
          triagePending: sql<number>`coalesce(${triageCounts.pending}, 0)::int`,
        })
        .from(projects)
        .leftJoin(openCounts, eq(openCounts.projectId, projects.id))
        .leftJoin(triageCounts, eq(triageCounts.projectId, projects.id))
        // A private board someone is not on is not listed, an admin's
        // included: its name is in Settings > Private boards, nothing else.
        .where(and(eq(projects.workspaceId, workspaceId), projectRowVisibleTo(viewerId)))
        .orderBy(projects.createdAt);

      return {
        projects: rows.map(({ autoCloseSince, ...row }) => ({
          ...row,
          autoCloseOlderToo: autoCloseTakesOlder(autoCloseSince),
        })),
      };
    },
  );

  serve(
    app,
    contracts['projects.create'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'project:create'),
        // A board can bring up to fifty issues with it (a template), so
        // making them is a write worth a limit of its own.
        rateLimit({ name: 'project-create', limit: BOARDS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const project = await db.transaction((tx) =>
        insertProject(tx, auditActor(request), { workspaceId, user, input }),
      );

      await publishEvent(db, {
        type: 'project.created',
        workspaceId,
        projectId: project.id,
        actorId: user.id,
      });

      return { project };
    },
  );

  serve(
    app,
    contracts['projects.get'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);

      return { project: await loadProject(db, workspaceId, projectId, currentUser(request).id) };
    },
  );

  serve(
    app,
    contracts['projects.update'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { projectId }, body: input }) => {
      const { workspaceId } = currentMembership(request);
      // Turning triage off puts what waits onto the board, a decision on each:
      // only a person makes it, never an agent or a script's token.
      if (
        (input.triageEnabled !== undefined || input.triageRota !== undefined) &&
        !decidesTriage(currentUser(request))
      ) {
        throw ApiError.forbidden('A person sets up triage');
      }
      // Approval is the check on everyone's work, so an admin sets it, never
      // the member whose work it checks, nor an agent.
      if (
        (input.requireApproval !== undefined || input.approverIds !== undefined) &&
        !setsApproval(currentMembership(request).role, currentUser(request).kind)
      ) {
        throw new ApiError(403, 'approval_admins_only', 'An admin sets up approval');
      }

      const before = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const now = new Date();
      const changes = await changesFor(db, workspaceId, before, input, now);

      const { updated, released, cyclesMade } = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(projects)
          .set({ ...changes, updatedAt: new Date() })
          .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
          .returning();

        // Deleted since it was loaded: there is nothing to record.
        if (!row) throw ApiError.notFound('Project not found');

        // Triage turned off: whatever was waiting goes onto the board rather
        // than staying out of sight with no inbox to find it in.
        // The project row is held by the update above, so an issue being filed
        // into triage meanwhile waits, then sees triage off (see `fileIssue`).
        const freed =
          input.triageEnabled === false
            ? await tx
                .update(issues)
                .set({ triageEnteredAt: null, triageSnoozedUntil: null, updatedAt: new Date() })
                .where(
                  and(
                    eq(issues.projectId, projectId),
                    eq(issues.workspaceId, workspaceId),
                    isNotNull(issues.triageEnteredAt),
                  ),
                )
                .returning({ id: issues.id })
            : [];

        const made = await cyclesMadeOnSave(tx, request.id, input, row, now);

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: projectId,
          eventType: 'project.updated',
          // Which fields, not their new text: a description is content, and
          // the trail records that something changed rather than copying it.
          payload: {
            key: before.key,
            name: row.name,
            fields: Object.keys(input),
            ...(freed.length > 0 ? { leftTriage: freed.length } : {}),
            ...(made > 0 ? { cyclesMade: made } : {}),
          },
        });

        return { updated: row, released: freed, cyclesMade: made };
      });

      if (cyclesMade > 0) {
        await tellBoardOfCycles(db, request.log, {
          workspaceId,
          projectId,
          actorId: currentUser(request).id,
        });
      }

      // Each one freed is new on every open board. Any one of these events
      // re-reads the board's list, so past a handful the rest add nothing
      // but round trips; and the change is committed, so a publish that
      // fails is logged rather than answered as a failure.
      try {
        for (const { id } of released.slice(0, RELEASED_EVENTS_MAX)) {
          await publishEvent(db, {
            type: 'issue.updated',
            workspaceId,
            projectId,
            issueId: id,
            actorId: currentUser(request).id,
          });
        }
      } catch (error) {
        request.log.warn({ err: error, projectId }, 'triage off: board events not sent');
      }
      return {
        project: { ...updated, autoCloseOlderToo: autoCloseTakesOlder(updated.autoCloseSince) },
      };
    },
  );

  serve(
    app,
    contracts['projects.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'project:delete')] },
    async (request, { params: { projectId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const project = await loadProject(db, workspaceId, projectId, user.id);

      await db.transaction(async (tx) => {
        // Its issues cascade, and their attachments with them; the files do
        // not, so their removal is queued before the rows disappear.
        await queueAttachmentPurge(
          tx,
          sql`${attachments.issueId} in (select id from issues where project_id = ${projectId}::uuid)`,
        );
        // Read again under a lock: a board made private since `loadProject`
        // must still leave its tombstone.
        const [locked] = await tx
          .select()
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
          .for('update');
        // A concurrent delete got there first and recorded it.
        if (!locked) throw ApiError.notFound('Project not found');
        // A private board leaves who was on it, so its Trash and trail stay theirs.
        await rememberPrivateBoard(tx, locked);

        const deleted = await tx
          .delete(projects)
          .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
          .returning({ id: projects.id });

        // A concurrent delete got there first and recorded it.
        if (deleted.length === 0) throw ApiError.notFound('Project not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: projectId,
          eventType: 'project.deleted',
          payload: { key: project.key, name: project.name },
        });
      });

      await publishEvent(db, {
        type: 'project.deleted',
        workspaceId,
        projectId,
        actorId: user.id,
      });

      return undefined;
    },
  );
}
