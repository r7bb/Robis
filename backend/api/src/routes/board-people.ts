import {
  type AuditActor,
  auditEvents,
  boardWatchers,
  comments,
  type Database,
  decisionFollows,
  decisions,
  documentLinks,
  documents,
  documentWatchers,
  type Executor,
  ideaPages,
  issues,
  issueWatchers,
  memberNow,
  projectMembers,
  projects,
  publishEvent,
  recordAudit,
  requestForms,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import { can, contracts, isUuid, type Role } from '@robis/shared';
import { and, asc, count, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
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

/**
 * Private boards (`board-access.ts`): who is on a board, adding and taking
 * people off, making it private or public again, and the admins' list of
 * private boards by name. Every change to who may read a board is in the
 * audit trail and shown to the board's own people, an admin adding
 * themselves included.
 */

/** Changes to a board's people one person may make in a minute. */
const CHANGES_PER_MINUTE = 30;
/** The most access changes a board's People section lists. */
const EVENTS_LISTED = 30;
/** The most people one board lists. */
const PEOPLE_LISTED = 500;
/** The most people the "would lose access" list names. */
const LOSING_LISTED = 200;

/** The trail's names for a change to who may read a board, and how its people see each. */
const ACCESS_EVENTS = {
  'project.made_private': 'made_private',
  'project.made_public': 'made_public',
  'project.person_added': 'added',
  'project.person_removed': 'removed',
  'project.admin_joined': 'admin_joined',
} as const;
type AccessEventType = keyof typeof ACCESS_EVENTS;

/** Whether this person may add people to a board and take them off: a person who may change boards. */
function managesPeople(role: Role, kind: string) {
  return kind === 'human' && can(role, 'project:update');
}

/** Whether this person may make a board private or public: an admin, never a token's agent. */
function changesPrivacy(role: Role, kind: string) {
  return kind === 'human' && can(role, 'project:privacy');
}

/** Who is on a board now, still in the workspace, oldest first. */
async function peopleOn(db: Executor, workspaceId: string, projectId: string) {
  return db
    .select({
      userId: users.id,
      name: users.name,
      username: users.username,
      kind: users.kind,
      role: workspaceMembers.role,
      addedAt: projectMembers.createdAt,
    })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, projectMembers.workspaceId),
        eq(workspaceMembers.userId, projectMembers.userId),
        memberNow(),
      ),
    )
    .where(
      and(eq(projectMembers.projectId, projectId), eq(projectMembers.workspaceId, workspaceId)),
    )
    .orderBy(asc(projectMembers.createdAt), asc(users.name))
    .limit(PEOPLE_LISTED);
}

/** The board's access changes from the trail, newest first, with names read now. */
async function accessEventsOf(db: Executor, workspaceId: string, projectId: string) {
  const rows = await db
    .select({
      id: auditEvents.id,
      eventType: auditEvents.eventType,
      actorName: users.name,
      payload: auditEvents.payload,
      at: auditEvents.createdAt,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorId))
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityType, 'project'),
        eq(auditEvents.entityId, projectId),
        inArray(auditEvents.eventType, Object.keys(ACCESS_EVENTS)),
      ),
    )
    .orderBy(desc(auditEvents.seq))
    .limit(EVENTS_LISTED);
  const personIds = [
    ...new Set(
      rows.flatMap((row) => {
        const { userId } = JSON.parse(row.payload) as { userId?: unknown };
        return typeof userId === 'string' && isUuid(userId) ? [userId] : [];
      }),
    ),
  ];
  const names =
    personIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, personIds))
      : [];
  const nameOf = new Map(names.map((row) => [row.id, row.name]));
  return rows.map((row) => {
    const { userId } = JSON.parse(row.payload) as { userId?: string };
    return {
      id: row.id,
      kind: ACCESS_EVENTS[row.eventType as AccessEventType],
      actorName: row.actorName,
      personName: userId ? (nameOf.get(userId) ?? null) : null,
      at: row.at,
    };
  });
}

/** What the People section shows, for someone who may read the board. */
async function peopleView(
  db: Executor,
  request: FastifyRequest,
  project: { id: string; workspaceId: string; private: boolean },
) {
  const { role } = currentMembership(request);
  const { kind } = currentUser(request);
  const [people, events] = await Promise.all([
    peopleOn(db, project.workspaceId, project.id),
    accessEventsOf(db, project.workspaceId, project.id),
  ]);
  return {
    private: project.private,
    people: people.map((person) => ({
      ...person,
      kind: person.kind === 'agent' ? ('agent' as const) : ('human' as const),
    })),
    events,
    canManage: managesPeople(role, kind),
    canChangePrivacy: changesPrivacy(role, kind),
  };
}

/** Of these ids, the ones of people (or agents) in the workspace now. */
async function inWorkspace(db: Executor, workspaceId: string, ids: readonly string[]) {
  const wanted = [...new Set(ids.filter(isUuid).map((id) => id.toLowerCase()))];
  if (wanted.length === 0) return [];
  const rows = await db
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, wanted),
        memberNow(),
      ),
    );
  return rows.map((row) => row.userId);
}

/** Put these people on a board; those already on it stay as they were. */
async function seat(
  tx: Tx,
  workspaceId: string,
  projectId: string,
  userIds: readonly string[],
  addedBy: string,
) {
  if (userIds.length === 0) return [];
  return tx
    .insert(projectMembers)
    .values(userIds.map((userId) => ({ projectId, userId, workspaceId, addedBy })))
    .onConflictDoNothing()
    .returning({ userId: projectMembers.userId });
}

/**
 * Everyone who has touched a board and is not on it: filed, been given,
 * said something on or watched one of its issues, or watched the board.
 * Who would stop reading it were it made private.
 */
async function touchedNotOn(db: Executor, workspaceId: string, projectId: string) {
  const onBoard = db
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, projectId));
  const boardIssues = db
    .select({ id: issues.id })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), eq(issues.workspaceId, workspaceId)));
  const touched = sql`(
    select ${issues.createdBy} as user_id from ${issues} where ${issues.projectId} = ${projectId}
    union select ${issues.assigneeId} from ${issues} where ${issues.projectId} = ${projectId}
    union select ${comments.authorId} from ${comments} where ${comments.issueId} in ${boardIssues}
    union select ${issueWatchers.userId} from ${issueWatchers} where ${issueWatchers.issueId} in ${boardIssues}
    union select ${boardWatchers.userId} from ${boardWatchers} where ${boardWatchers.projectId} = ${projectId}
  )`;
  return db
    .select({ userId: users.id, name: users.name, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        sql`${workspaceMembers.userId} in (select user_id from ${touched} as touched_)`,
        notInArray(workspaceMembers.userId, onBoard),
        memberNow(),
      ),
    )
    .orderBy(asc(users.name))
    .limit(LOSING_LISTED);
}

/** What a board shows to anyone outside the workspace now. */
async function openToAnyoneOn(db: Executor, workspaceId: string, projectId: string) {
  const onBoard = (table: typeof ideaPages | typeof requestForms) =>
    db
      .select({ id: table.id })
      .from(table)
      .where(
        and(
          eq(table.projectId, projectId),
          eq(table.workspaceId, workspaceId),
          eq(table.enabled, true),
        ),
      )
      .limit(1);
  const [ideaPage] = await onBoard(ideaPages);
  const [requestForm] = await onBoard(requestForms);
  const [shared] = await db
    .select({ n: count() })
    .from(documentLinks)
    .innerJoin(documents, eq(documents.id, documentLinks.documentId))
    .where(and(eq(documentLinks.workspaceId, workspaceId), eq(documents.projectId, projectId)));
  return {
    ideaPage: ideaPage !== undefined,
    requestForm: requestForm !== undefined,
    sharedDocuments: Number(shared?.n ?? 0),
  };
}

/**
 * Once a board is private, or someone is taken off one: every page inside
 * its documents is its own too (made before pages took their parent's
 * board), whoever is not on it stops following it, its documents and its
 * decisions, and
 * its documents' public links are turned off, each in the trail. In the
 * caller's transaction.
 */
async function closeBoard(tx: Tx, actor: AuditActor, workspaceId: string, projectId: string) {
  await tx.execute(sql`
    with recursive down(id) as (
      select id from documents where project_id = ${projectId} and workspace_id = ${workspaceId}
      union
      select d.id from documents d join down on d.parent_id = down.id
       where d.workspace_id = ${workspaceId}
    )
    update documents set project_id = ${projectId}
     where id in (select id from down) and project_id is null
  `);
  const onBoard = tx
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, projectId));
  const boardDocuments = tx
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.projectId, projectId), eq(documents.workspaceId, workspaceId)));
  await tx
    .delete(documentWatchers)
    .where(
      and(
        eq(documentWatchers.workspaceId, workspaceId),
        inArray(documentWatchers.documentId, boardDocuments),
        notInArray(documentWatchers.userId, onBoard),
      ),
    );
  await tx
    .delete(boardWatchers)
    .where(
      and(
        eq(boardWatchers.workspaceId, workspaceId),
        eq(boardWatchers.projectId, projectId),
        notInArray(boardWatchers.userId, onBoard),
      ),
    );
  await tx.delete(decisionFollows).where(
    and(
      eq(decisionFollows.workspaceId, workspaceId),
      inArray(
        decisionFollows.decisionId,
        tx
          .select({ id: decisions.id })
          .from(decisions)
          .where(and(eq(decisions.projectId, projectId), eq(decisions.workspaceId, workspaceId))),
      ),
      notInArray(decisionFollows.userId, onBoard),
    ),
  );
  const revoked = await tx
    .delete(documentLinks)
    .where(
      and(
        eq(documentLinks.workspaceId, workspaceId),
        inArray(documentLinks.documentId, boardDocuments),
      ),
    )
    .returning({ documentId: documentLinks.documentId });
  if (revoked.length === 0) return;
  const titled = await tx
    .select({ id: documents.id, title: documents.title, projectId: documents.projectId })
    .from(documents)
    .where(
      inArray(
        documents.id,
        revoked.map((row) => row.documentId),
      ),
    );
  for (const document of titled) {
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'document',
      entityId: document.id,
      eventType: 'document.link_revoked',
      payload: { title: document.title, projectId: document.projectId, reason: 'board_private' },
    });
  }
}

/** Tell the workspace's gateways and its people that who may read a board changed. */
function accessChanged(db: Database, workspaceId: string, projectId: string, actorId: string) {
  return publishEvent(db, { type: 'board.access_changed', workspaceId, projectId, actorId });
}

/** How many people are on each of these boards. */
async function headcounts(db: Executor, workspaceId: string, projectIds: readonly string[]) {
  if (projectIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ projectId: projectMembers.projectId, people: count() })
    .from(projectMembers)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, projectMembers.workspaceId),
        eq(workspaceMembers.userId, projectMembers.userId),
        memberNow(),
      ),
    )
    .where(
      and(
        eq(projectMembers.workspaceId, workspaceId),
        inArray(projectMembers.projectId, [...projectIds]),
      ),
    )
    .groupBy(projectMembers.projectId);
  return new Map(rows.map((row) => [row.projectId, Number(row.people)]));
}

export async function boardPeopleRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const changeLimit = rateLimit({
    name: 'board-people',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['boardPeople.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return peopleView(db, request, project);
    },
  );

  serve(
    app,
    contracts['boardPeople.add'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), changeLimit] },
    async (request, { params: { projectId }, body }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      if (!managesPeople(role, user.kind)) throw ApiError.forbidden('A person adds people');
      const project = await loadProject(db, workspaceId, projectId, user.id);
      const [target] = await inWorkspace(db, workspaceId, [body.userId]);
      if (!target) {
        throw ApiError.badRequest(
          'Only someone in this workspace can be added',
          'not_in_workspace',
        );
      }
      await db.transaction(async (tx) => {
        const added = await seat(tx, workspaceId, project.id, [target], user.id);
        if (added.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: project.id,
          eventType: 'project.person_added',
          payload: { key: project.key, userId: target },
        });
      });
      await accessChanged(db, workspaceId, project.id, user.id);
      return peopleView(db, request, project);
    },
  );

  serve(
    app,
    contracts['boardPeople.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read'), changeLimit] },
    async (request, { params: { projectId, userId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const project = await loadProject(db, workspaceId, projectId, user.id);
      const leaving = userId.toLowerCase() === user.id;
      // Anyone may leave a board; taking someone else off is a manager's.
      if (!leaving && !managesPeople(role, user.kind)) throw ApiError.forbidden();
      if (!isUuid(userId)) throw ApiError.notFound('Not on this board');
      await db.transaction(async (tx) => {
        // Held, so two people leaving at once cannot both be the one before last.
        const [board] = await tx
          .select({ private: projects.private })
          .from(projects)
          .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspaceId)))
          .for('update');
        if (!board) throw ApiError.notFound('Project not found');
        const others = await tx
          .select({ userId: projectMembers.userId })
          .from(projectMembers)
          .where(eq(projectMembers.projectId, project.id));
        if (!others.some((row) => row.userId === userId.toLowerCase())) {
          throw ApiError.notFound('Not on this board');
        }
        if (board.private && others.length <= 1) {
          throw ApiError.conflict('A private board keeps at least one person on it', 'last_person');
        }
        await tx
          .delete(projectMembers)
          .where(
            and(
              eq(projectMembers.projectId, project.id),
              eq(projectMembers.userId, userId.toLowerCase()),
            ),
          );
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: project.id,
          eventType: 'project.person_removed',
          payload: { key: project.key, userId: userId.toLowerCase() },
        });
        // Off a private board: no longer following it or its documents.
        if (board.private) await closeBoard(tx, auditActor(request), workspaceId, project.id);
      });
      await accessChanged(db, workspaceId, project.id, user.id);
      // Whoever left a private board cannot read its people any more.
      if (leaving && project.private) {
        return {
          private: true,
          people: [],
          events: [],
          canManage: false,
          canChangePrivacy: changesPrivacy(role, user.kind),
        };
      }
      return peopleView(db, request, project);
    },
  );

  serve(
    app,
    contracts['boardPeople.wouldLose'],
    { preHandler: [requireAuth, requireMembership(db, 'project:privacy')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return {
        people: await touchedNotOn(db, workspaceId, project.id),
        openToAnyone: await openToAnyoneOn(db, workspaceId, project.id),
      };
    },
  );

  serve(
    app,
    contracts['boardPeople.setPrivacy'],
    { preHandler: [requireAuth, requireMembership(db, 'project:privacy'), changeLimit] },
    async (request, { params: { projectId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      // An admin who is not on a private board joins it first, in the open.
      const project = await loadProject(db, workspaceId, projectId, user.id);
      if (project.private === body.private) return peopleView(db, request, project);
      const kept = body.private ? await inWorkspace(db, workspaceId, body.keep) : [];

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(projects)
          .set({ private: body.private, updatedAt: new Date() })
          .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspaceId)))
          .returning();
        if (!row) throw ApiError.notFound('Project not found');
        // Whoever makes it private stays on it, with whoever they chose.
        const seated = body.private
          ? await seat(tx, workspaceId, project.id, [user.id, ...kept], user.id)
          : [];
        if (body.private) await closeBoard(tx, auditActor(request), workspaceId, project.id);
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: project.id,
          eventType: body.private ? 'project.made_private' : 'project.made_public',
          payload: {
            key: project.key,
            ...(body.private ? { kept: kept.length, added: seated.length } : {}),
          },
        });
        return row;
      });
      await accessChanged(db, workspaceId, project.id, user.id);
      return peopleView(db, request, updated);
    },
  );

  serve(
    app,
    contracts['privateBoards.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:privacy')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      // Names only: nothing else of a board is read here.
      const boards = await db
        .select({
          id: projects.id,
          name: projects.name,
          joined: sql<boolean>`exists (
            select 1 from project_members pm_
             where pm_.project_id = ${projects}.id and pm_.user_id = ${userId}
          )`,
        })
        .from(projects)
        .where(and(eq(projects.workspaceId, workspaceId), eq(projects.private, true)))
        .orderBy(asc(projects.name));
      const people = await headcounts(
        db,
        workspaceId,
        boards.map((board) => board.id),
      );
      return {
        boards: boards.map((board) => ({
          ...board,
          joined: Boolean(board.joined),
          people: people.get(board.id) ?? 0,
        })),
      };
    },
  );

  serve(
    app,
    contracts['privateBoards.join'],
    { preHandler: [requireAuth, requireMembership(db, 'project:privacy'), changeLimit] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      if (!isUuid(projectId)) throw ApiError.notFound('Project not found');
      await db.transaction(async (tx) => {
        const [board] = await tx
          .select({ id: projects.id, key: projects.key })
          .from(projects)
          .where(
            and(
              eq(projects.id, projectId),
              eq(projects.workspaceId, workspaceId),
              eq(projects.private, true),
            ),
          )
          .for('share');
        if (!board) throw ApiError.notFound('Project not found');
        const added = await seat(tx, workspaceId, board.id, [user.id], user.id);
        if (added.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: board.id,
          eventType: 'project.admin_joined',
          payload: { key: board.key, userId: user.id },
        });
      });
      await accessChanged(db, workspaceId, projectId.toLowerCase(), user.id);
      return { joined: true as const };
    },
  );
}
