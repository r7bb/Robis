import {
  boardVisibleTo,
  type Database,
  documents,
  documentVisibleTo,
  type Executor,
  favourites,
  holdLock,
  projectRowVisibleTo,
  projects,
  savedViews,
} from '@robis/database';
import {
  can,
  contracts,
  FAVOURITES_MAX,
  type FavouriteKind,
  isUuid,
  type Role,
} from '@robis/shared';
import { and, count, eq, max, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { readFilter, readLayout } from './saved-views.ts';

/**
 * Favourites: boards, documents and saved views a person keeps within reach
 * in their sidebar, in an order of their own. Theirs alone, like starred
 * issues, so nothing is announced or audited. Whoever can read a thing may
 * keep it: a board or document with `project:read`, as their own read
 * routes ask, and a saved view with `issue:read`, as the views list asks.
 *
 * A favourite points at one of three tables, so the database cannot clear
 * it when its target goes (a board's deletion takes its views and documents
 * with it, too). Instead a favourite whose target is gone, or is no longer
 * in this workspace, is left out when read and cleared the next time its
 * person adds or reorders, before the cap is counted.
 */

/** Favourites one person may add, take out or reorder in a minute. */
const CHANGES_PER_MINUTE = 60;

const NOT_FOUND: Record<FavouriteKind, string> = {
  project: 'Project not found',
  document: 'Document not found',
  view: 'View not found',
};

type Favourite = {
  id: string;
  kind: FavouriteKind;
  targetId: string;
  name: string;
  position: number;
  documentKind: 'text' | 'whiteboard' | null;
  view: {
    projectId: string;
    projectName: string;
    filter: ReturnType<typeof readFilter>;
    layout: ReturnType<typeof readLayout>;
  } | null;
};

const lockKey = (userId: string, workspaceId: string) => `favourites:${userId}:${workspaceId}`;

/** The target, if it is in this workspace and this person may read it; a 404 otherwise. */
async function assertTarget(
  db: Executor,
  { workspaceId, role, userId }: { workspaceId: string; role: Role; userId: string },
  kind: FavouriteKind,
  targetId: string,
) {
  if (!isUuid(targetId)) throw ApiError.notFound(NOT_FOUND[kind]);
  const table = { project: projects, document: documents, view: savedViews }[kind];
  // A view is read with the board's issues; one who may not read those may not keep it.
  const readable = kind !== 'view' || can(role, 'issue:read');
  const [row] = readable
    ? await db
        .select({ id: table.id })
        .from(table)
        .where(
          and(
            eq(table.id, targetId),
            eq(table.workspaceId, workspaceId),
            // Someone else's draft is not there for them to keep, nor
            // anything of a private board they are not on.
            kind === 'document' ? documentVisibleTo(userId) : undefined,
            kind === 'project' ? projectRowVisibleTo(userId) : undefined,
            kind === 'view' ? boardVisibleTo(userId, savedViews.projectId) : undefined,
          ),
        )
        .limit(1)
    : [];
  if (!row) throw ApiError.notFound(NOT_FOUND[kind]);
}

/** Clear this person's favourites here whose target is gone or has left the workspace. */
async function clearGone(tx: Executor, userId: string, workspaceId: string) {
  const there = (table: typeof projects | typeof documents | typeof savedViews) =>
    sql`exists (select 1 from ${table} t where t.id = ${favourites}.target_id and t.workspace_id = ${favourites}.workspace_id)`;
  await tx.delete(favourites).where(
    and(
      eq(favourites.userId, userId),
      eq(favourites.workspaceId, workspaceId),
      sql`not (
          (${favourites}.kind = 'project' and ${there(projects)})
          or (${favourites}.kind = 'document' and ${there(documents)})
          or (${favourites}.kind = 'view' and ${there(savedViews)})
        )`,
    ),
  );
}

/** This person's favourites here that they can still read, in their order. */
async function favouritesOf(
  db: Executor,
  userId: string,
  workspaceId: string,
  role: Role,
): Promise<Favourite[]> {
  const mine = (kind: FavouriteKind) =>
    and(
      eq(favourites.userId, userId),
      eq(favourites.workspaceId, workspaceId),
      eq(favourites.kind, kind),
    );
  const base = {
    id: favourites.id,
    targetId: favourites.targetId,
    position: favourites.position,
    createdAt: favourites.createdAt,
  };
  const [boards, docs, views] = await Promise.all([
    db
      .select({ ...base, name: projects.name })
      .from(favourites)
      .innerJoin(
        projects,
        and(
          eq(projects.id, favourites.targetId),
          eq(projects.workspaceId, workspaceId),
          projectRowVisibleTo(userId),
        ),
      )
      .where(mine('project')),
    db
      .select({ ...base, name: documents.title, documentKind: documents.kind })
      .from(favourites)
      .innerJoin(
        documents,
        and(
          eq(documents.id, favourites.targetId),
          eq(documents.workspaceId, workspaceId),
          documentVisibleTo(userId),
        ),
      )
      .where(mine('document')),
    can(role, 'issue:read')
      ? db
          .select({
            ...base,
            name: savedViews.name,
            projectId: savedViews.projectId,
            projectName: projects.name,
            filter: savedViews.filter,
            layout: savedViews.layout,
          })
          .from(favourites)
          .innerJoin(
            savedViews,
            and(eq(savedViews.id, favourites.targetId), eq(savedViews.workspaceId, workspaceId)),
          )
          .innerJoin(
            projects,
            and(eq(projects.id, savedViews.projectId), projectRowVisibleTo(userId)),
          )
          .where(mine('view'))
      : [],
  ]);
  const all = [
    ...boards.map((row) => ({ ...row, kind: 'project' as const, documentKind: null, view: null })),
    ...docs.map((row) => ({ ...row, kind: 'document' as const, view: null })),
    ...views.map(({ projectId, projectName, filter, layout, ...row }) => ({
      ...row,
      kind: 'view' as const,
      documentKind: null,
      view: { projectId, projectName, filter: readFilter(filter), layout: readLayout(layout) },
    })),
  ];
  return all
    .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime())
    .map(({ createdAt: _createdAt, ...row }) => row);
}

export async function favouriteRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const changeLimit = rateLimit({
    name: 'favourites',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['favourites.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => {
      const { workspaceId, role } = currentMembership(request);
      return { favourites: await favouritesOf(db, currentUser(request).id, workspaceId, role) };
    },
  );

  serve(
    app,
    contracts['favourites.add'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read'), changeLimit] },
    async (request, { params: { kind, targetId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const userId = currentUser(request).id;
      await assertTarget(db, { workspaceId, role, userId }, kind, targetId);
      await db.transaction(async (tx) => {
        // One change at a time per person here, so two adds at once cannot
        // both pass the cap or take the same place.
        await holdLock(tx, lockKey(userId, workspaceId));
        await clearGone(tx, userId, workspaceId);
        const mine = and(eq(favourites.userId, userId), eq(favourites.workspaceId, workspaceId));
        const [already] = await tx
          .select({ id: favourites.id })
          .from(favourites)
          .where(and(mine, eq(favourites.kind, kind), eq(favourites.targetId, targetId)));
        if (already) return;
        const [kept] = await tx
          .select({ n: count(), last: max(favourites.position) })
          .from(favourites)
          .where(mine);
        if ((kept?.n ?? 0) >= FAVOURITES_MAX) {
          throw ApiError.conflict(
            `You can keep up to ${FAVOURITES_MAX} favourites here. Take one out to make room.`,
            'too_many_favourites',
          );
        }
        await tx.insert(favourites).values({
          workspaceId,
          userId,
          kind,
          targetId,
          position: (kept?.last ?? -1) + 1,
        });
      });
      return undefined;
    },
  );

  serve(
    app,
    contracts['favourites.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read'), changeLimit] },
    async (request, { params: { kind, targetId } }) => {
      const { workspaceId } = currentMembership(request);
      // Taking out is always allowed, even once the target is gone: only
      // this person's own row is touched, so nothing elsewhere is probed.
      if (!isUuid(targetId)) throw ApiError.notFound(NOT_FOUND[kind]);
      await db
        .delete(favourites)
        .where(
          and(
            eq(favourites.userId, currentUser(request).id),
            eq(favourites.workspaceId, workspaceId),
            eq(favourites.kind, kind),
            eq(favourites.targetId, targetId),
          ),
        );
      return undefined;
    },
  );

  serve(
    app,
    contracts['favourites.reorder'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read'), changeLimit] },
    async (request, { body: { favouriteIds } }) => {
      const { workspaceId, role } = currentMembership(request);
      const userId = currentUser(request).id;
      const wanted = favouriteIds.map((id) => id.toLowerCase());
      await db.transaction(async (tx) => {
        await holdLock(tx, lockKey(userId, workspaceId));
        await clearGone(tx, userId, workspaceId);
        const shown = await favouritesOf(tx, userId, workspaceId, role);
        const known = new Set(shown.map((row) => row.id));
        // Every one shown, each once and nothing else: an order made before
        // one was added or taken out is refused, not half applied.
        if (wanted.length !== known.size || wanted.some((id) => !known.has(id))) {
          throw ApiError.conflict(
            'Your favourites changed meanwhile: order them again',
            'stale_order',
          );
        }
        const placeOf = new Map(shown.map((row) => [row.id, row.position]));
        for (const [place, id] of wanted.entries()) {
          if (placeOf.get(id) === place) continue;
          await tx
            .update(favourites)
            .set({ position: place })
            .where(and(eq(favourites.id, id), eq(favourites.userId, userId)));
        }
      });
      return { favourites: await favouritesOf(db, userId, workspaceId, role) };
    },
  );
}
