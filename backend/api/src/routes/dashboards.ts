import {
  type Database,
  dashboards,
  type Executor,
  hiddenBoardIds,
  holdLock,
  projectRowVisibleTo,
  projects,
  recordAudit,
  type Tx,
  users,
} from '@robis/database';
import {
  contracts,
  DASHBOARDS_MAX,
  DASHBOARDS_PER_PERSON_MAX,
  type DashboardWidget,
  isUuid,
  mayChangeDashboard,
  maySeeDashboard,
  type Role,
  readDashboardWidgets,
  widgetProjectIds,
} from '@robis/shared';
import { and, asc, count, eq, inArray, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Dashboards: Insights views pinned in an order of someone's own. Reading
 * one needs what Insights needs (issue:read), so a guest keeps dashboards
 * as they read Insights. A private dashboard is its maker's alone, a 404 to
 * anyone else, an admin included; a shared one is read by the workspace and
 * changed by its maker or an admin. Every query keeps to the workspace, and
 * every change is on the audit trail, a private dashboard's name left out
 * of it since the trail is read by the whole workspace.
 */

/** Changes a person may make in a minute: rearranging is a click a step. */
const WRITES_PER_MINUTE = 60;

const columns = {
  id: dashboards.id,
  name: dashboards.name,
  shared: dashboards.shared,
  ownerId: dashboards.ownerId,
  ownerName: users.name,
  widgets: dashboards.widgets,
  createdAt: dashboards.createdAt,
  updatedAt: dashboards.updatedAt,
};

type Row = {
  id: string;
  name: string;
  shared: boolean;
  ownerId: string | null;
  ownerName: string | null;
  widgets: unknown;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Who reads a dashboard, and the private boards they are not on: a widget
 * naming one of those is left out for them, so a shared dashboard does not
 * show a board they may not see (board-access.ts).
 */
type Reader = { userId: string; role: Role; hidden: ReadonlySet<string> };

const present = (row: Row, reader: Reader) => ({
  ...row,
  // A maker whose account is gone is no one's name.
  ownerName: row.ownerId === null ? null : row.ownerName,
  widgets: readDashboardWidgets(row.widgets).filter((widget) =>
    widgetProjectIds([widget]).every((id) => !reader.hidden.has(id)),
  ),
  mine: row.ownerId === reader.userId,
  canChange: mayChangeDashboard(reader.role, reader.userId, row),
});

async function readerOf(db: Executor, request: FastifyRequest): Promise<Reader> {
  const userId = currentUser(request).id;
  const { workspaceId, role } = currentMembership(request);
  return { userId, role, hidden: await hiddenBoardIds(db, workspaceId, userId) };
}

/** One dashboard of this workspace with its maker's name, whoever may see it. */
async function findDashboard(db: Executor, workspaceId: string, dashboardId: string) {
  const [row] = await db
    .select(columns)
    .from(dashboards)
    .leftJoin(users, eq(users.id, dashboards.ownerId))
    .where(and(eq(dashboards.id, dashboardId), eq(dashboards.workspaceId, workspaceId)));
  return row;
}

/** This workspace's dashboard as the reader may see it; a 404 when it is not theirs to see. */
async function visibleDashboard(db: Executor, request: FastifyRequest, dashboardId: string) {
  const { workspaceId } = currentMembership(request);
  if (!isUuid(dashboardId)) throw ApiError.notFound('Dashboard not found');
  const row = await findDashboard(db, workspaceId, dashboardId);
  if (!row || !maySeeDashboard(currentUser(request).id, row)) {
    throw ApiError.notFound('Dashboard not found');
  }
  return row;
}

/**
 * The boards widgets name must be this workspace's, so a dashboard cannot
 * be used to probe ids from elsewhere.
 */
async function assertBoardsInWorkspace(
  db: Executor,
  workspaceId: string,
  viewerId: string,
  widgets: readonly DashboardWidget[],
) {
  const ids = widgetProjectIds(widgets);
  if (ids.length === 0) return;
  // And boards the maker may read: a private board they are not on is not there.
  const [found] = await db
    .select({ n: count() })
    .from(projects)
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        inArray(projects.id, ids),
        projectRowVisibleTo(viewerId),
      ),
    );
  if ((found?.n ?? 0) !== ids.length) {
    throw ApiError.badRequest('That board is not one of this workspace’s', 'bad_widget');
  }
}

/** What the trail says of a dashboard: its name only once the workspace can see it. */
const trailed = (row: { name: string; shared: boolean }) =>
  row.shared ? { name: row.name, shared: true } : { shared: false };

type Change = { name?: string; shared?: boolean; widgets?: DashboardWidget[] };

/** The set clause for a change: only the fields sent. */
const changesOf = (body: Change) => ({
  ...(body.name !== undefined ? { name: body.name } : {}),
  ...(body.shared !== undefined ? { shared: body.shared } : {}),
  ...(body.widgets !== undefined ? { widgets: body.widgets } : {}),
  updatedAt: new Date(),
});

/**
 * Change a dashboard the reader may change, its row held while it does so
 * two edits at once apply one after the other, and write it to the trail.
 */
async function changeDashboard(tx: Tx, request: FastifyRequest, dashboardId: string, body: Change) {
  const { workspaceId } = currentMembership(request);
  const reader = await readerOf(tx, request);
  const mine = and(eq(dashboards.id, dashboardId), eq(dashboards.workspaceId, workspaceId));
  await tx.select({ id: dashboards.id }).from(dashboards).where(mine).for('update');
  const before = await visibleDashboard(tx, request, dashboardId);
  if (!mayChangeDashboard(reader.role, reader.userId, before)) throw ApiError.forbidden();
  // Kept to nobody once its maker is gone, it would be lost to everyone.
  if (body.shared === false && before.ownerId === null) {
    throw ApiError.badRequest(
      'A dashboard whose maker has left stays shared',
      'dashboard_ownerless',
    );
  }
  // Widgets on boards the reader cannot see were never shown to them, so
  // they are kept as they were rather than lost with this change.
  const unseen = readDashboardWidgets(before.widgets).filter((widget) =>
    widgetProjectIds([widget]).some((id) => reader.hidden.has(id)),
  );
  const change =
    body.widgets !== undefined && unseen.length > 0
      ? { ...body, widgets: [...body.widgets, ...unseen] }
      : body;
  const [changed] = await tx
    .update(dashboards)
    .set(changesOf(change))
    .where(mine)
    .returning({ name: dashboards.name, shared: dashboards.shared });
  if (!changed) throw ApiError.notFound('Dashboard not found');
  const renamed = changed.shared && before.shared && before.name !== changed.name;
  await recordAudit(tx, auditActor(request), {
    workspaceId,
    entityType: 'dashboard',
    entityId: before.id,
    eventType: 'dashboard.updated',
    payload: {
      ...trailed(changed),
      ...(renamed ? { from: before.name } : {}),
      fields: Object.keys(body).sort(),
    },
  });
  return (await findDashboard(tx, workspaceId, before.id))!;
}

export async function dashboardRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const writeLimit = rateLimit({
    name: 'dashboard-write',
    limit: WRITES_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['dashboards.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(db, request);
      const rows = await db
        .select(columns)
        .from(dashboards)
        .leftJoin(users, eq(users.id, dashboards.ownerId))
        .where(
          and(
            eq(dashboards.workspaceId, workspaceId),
            or(eq(dashboards.ownerId, reader.userId), eq(dashboards.shared, true)),
          ),
        )
        .orderBy(asc(sql`lower(${dashboards.name})`), asc(dashboards.createdAt));
      return { dashboards: rows.map((row) => present(row, reader)) };
    },
  );

  serve(
    app,
    contracts['dashboards.get'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { dashboardId } }) => {
      const row = await visibleDashboard(db, request, dashboardId);
      return { dashboard: present(row, await readerOf(db, request)) };
    },
  );

  serve(
    app,
    contracts['dashboards.create'],
    { preHandler: [requireAuth, writeLimit, requireMembership(db, 'issue:read')] },
    async (request, { body }, reply) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(db, request);
      await assertBoardsInWorkspace(db, workspaceId, reader.userId, body.widgets);
      const actor = auditActor(request);

      return withIdempotency(db, request, reply, 201, async () => {
        const dashboard = await db.transaction(async (tx) => {
          // One create at a time per workspace, so two at once cannot both pass the cap.
          await holdLock(tx, `dashboards:${workspaceId}`);
          const [kept] = await tx
            .select({ n: count() })
            .from(dashboards)
            .where(eq(dashboards.workspaceId, workspaceId));
          if ((kept?.n ?? 0) >= DASHBOARDS_MAX) {
            throw ApiError.conflict(
              `A workspace keeps up to ${DASHBOARDS_MAX} dashboards; delete one first`,
              'too_many_dashboards',
            );
          }
          const [mine] = await tx
            .select({ n: count() })
            .from(dashboards)
            .where(
              and(eq(dashboards.workspaceId, workspaceId), eq(dashboards.ownerId, reader.userId)),
            );
          if ((mine?.n ?? 0) >= DASHBOARDS_PER_PERSON_MAX) {
            throw ApiError.conflict(
              `One person keeps up to ${DASHBOARDS_PER_PERSON_MAX} dashboards in a workspace; delete one first`,
              'too_many_dashboards',
            );
          }
          const [made] = await tx
            .insert(dashboards)
            .values({
              workspaceId,
              name: body.name,
              shared: body.shared,
              ownerId: reader.userId,
              widgets: body.widgets,
            })
            .returning({ id: dashboards.id });
          await recordAudit(tx, actor, {
            workspaceId,
            entityType: 'dashboard',
            entityId: made!.id,
            eventType: 'dashboard.created',
            payload: { ...trailed(body), widgets: body.widgets.length },
          });
          return (await findDashboard(tx, workspaceId, made!.id))!;
        });
        return shape(contracts['dashboards.create'], { dashboard: present(dashboard, reader) });
      });
    },
  );

  serve(
    app,
    contracts['dashboards.update'],
    { preHandler: [requireAuth, writeLimit, requireMembership(db, 'issue:read')] },
    async (request, { params: { dashboardId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(db, request);
      if (!isUuid(dashboardId)) throw ApiError.notFound('Dashboard not found');
      if (body.widgets) {
        await assertBoardsInWorkspace(db, workspaceId, reader.userId, body.widgets);
      }

      const dashboard = await db.transaction((tx) =>
        changeDashboard(tx, request, dashboardId, body),
      );
      return { dashboard: present(dashboard, reader) };
    },
  );

  serve(
    app,
    contracts['dashboards.delete'],
    { preHandler: [requireAuth, writeLimit, requireMembership(db, 'issue:read')] },
    async (request, { params: { dashboardId } }) => {
      const { workspaceId } = currentMembership(request);
      const reader = await readerOf(db, request);
      const dashboard = await visibleDashboard(db, request, dashboardId);
      if (!mayChangeDashboard(reader.role, reader.userId, dashboard)) throw ApiError.forbidden();
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(dashboards)
          .where(and(eq(dashboards.id, dashboard.id), eq(dashboards.workspaceId, workspaceId)))
          .returning({ id: dashboards.id });
        // Deleted by someone else a moment ago: theirs is the event.
        if (gone.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'dashboard',
          entityId: dashboard.id,
          eventType: 'dashboard.deleted',
          payload: trailed(dashboard),
        });
      });
      return undefined;
    },
  );
}

/**
 * Someone leaving a workspace, or taken out of it, takes their private
 * dashboards there with them: no one else could ever open them. Shared ones
 * stay for the team, with no maker.
 */
export async function forgetDashboards(tx: Executor, workspaceId: string, userId: string) {
  const mine = and(eq(dashboards.workspaceId, workspaceId), eq(dashboards.ownerId, userId));
  await tx.delete(dashboards).where(and(mine, eq(dashboards.shared, false)));
  await tx
    .update(dashboards)
    .set({ ownerId: null })
    .where(and(mine, eq(dashboards.shared, true)));
}
