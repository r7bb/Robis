import {
  type Database,
  type Executor,
  hillPositions,
  holdLock,
  issues,
  milestones,
  projects,
  publishEvent,
  users,
} from '@robis/database';
import {
  CLOSED_STATUSES,
  contracts,
  HILL_GHOST_DAYS,
  HILL_HISTORY_MAX,
  HILL_ISSUES_MAX,
  type HillSubjectKind,
} from '@robis/shared';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, notInArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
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
import { loadProject } from './projects.ts';

const DAY_MS = 86_400_000;

/** Dots moved a minute, per person: a drag saves once, when it is let go. */
const MOVES_PER_MINUTE = 120;

/** One dot moved at a time per board, so two moves at once each compare with the last. */
const lockKey = (projectId: string) => `hill:${projectId}`;

type Subject = { id: string; name: string; key: string | null };

/**
 * What a board's dots stand for: its milestones, in its order, when it has
 * any; otherwise its open parent issues (out of triage, with at least one
 * sub-issue), oldest first, at most `HILL_ISSUES_MAX`.
 */
async function hillSubjects(
  db: Executor,
  workspaceId: string,
  projectId: string,
): Promise<{ kind: HillSubjectKind; subjects: Subject[] }> {
  const marks = await db
    .select({ id: milestones.id, name: milestones.name })
    .from(milestones)
    .where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, projectId)))
    .orderBy(asc(milestones.position), asc(milestones.createdAt), asc(milestones.id));
  if (marks.length > 0) {
    return { kind: 'milestone', subjects: marks.map((mark) => ({ ...mark, key: null })) };
  }
  const child = alias(issues, 'hill_child');
  const parents = db
    .selectDistinct({ id: child.parentId })
    .from(child)
    .where(and(eq(child.workspaceId, workspaceId), isNotNull(child.parentId)));
  const open = await db
    .select({
      id: issues.id,
      name: issues.title,
      key: sql<string>`${projects.key} || '-' || ${issues.number}`,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(issues.projectId, projectId),
        isNull(issues.triageEnteredAt),
        notInArray(issues.status, [...CLOSED_STATUSES]),
        inArray(issues.id, parents),
      ),
    )
    .orderBy(asc(issues.number))
    .limit(HILL_ISSUES_MAX);
  return { kind: 'issue', subjects: open };
}

const mover = alias(users, 'hill_mover');

/** Each subject's last move, at or before `upTo` when given: where it stood then. */
function lastMoves(
  db: Executor,
  where: { workspaceId: string; projectId: string; kind: HillSubjectKind; ids: string[] },
  upTo?: Date,
) {
  return db
    .selectDistinctOn([hillPositions.subjectId], {
      subjectId: hillPositions.subjectId,
      position: hillPositions.position,
      movedAt: hillPositions.movedAt,
      movedByName: mover.name,
    })
    .from(hillPositions)
    .leftJoin(mover, eq(mover.id, hillPositions.movedBy))
    .where(
      and(
        eq(hillPositions.workspaceId, where.workspaceId),
        eq(hillPositions.projectId, where.projectId),
        eq(hillPositions.subjectKind, where.kind),
        inArray(hillPositions.subjectId, where.ids),
        upTo ? lte(hillPositions.movedAt, upTo) : undefined,
      ),
    )
    .orderBy(hillPositions.subjectId, desc(hillPositions.movedAt), desc(hillPositions.id));
}

/** The board's hill as the API answers: every dot, its week-ago ghost and the latest moves. */
async function hillOf(db: Executor, workspaceId: string, projectId: string, now = new Date()) {
  const { kind, subjects } = await hillSubjects(db, workspaceId, projectId);
  if (subjects.length === 0) return { kind, subjects: [], history: [] };
  const where = { workspaceId, projectId, kind, ids: subjects.map((s) => s.id) };
  const weekAgo = new Date(now.getTime() - HILL_GHOST_DAYS * DAY_MS);
  const [current, then, history] = await Promise.all([
    lastMoves(db, where),
    lastMoves(db, where, weekAgo),
    db
      .select({
        subjectId: hillPositions.subjectId,
        position: hillPositions.position,
        movedAt: hillPositions.movedAt,
        movedByName: mover.name,
      })
      .from(hillPositions)
      .leftJoin(mover, eq(mover.id, hillPositions.movedBy))
      .where(
        and(
          eq(hillPositions.workspaceId, workspaceId),
          eq(hillPositions.projectId, projectId),
          eq(hillPositions.subjectKind, kind),
          inArray(hillPositions.subjectId, where.ids),
        ),
      )
      .orderBy(desc(hillPositions.movedAt), desc(hillPositions.id))
      .limit(HILL_HISTORY_MAX),
  ]);
  const nowOf = new Map(current.map((row) => [row.subjectId, row]));
  const thenOf = new Map(then.map((row) => [row.subjectId, row.position]));
  const nameOf = new Map(subjects.map((s) => [s.id, s.name]));
  return {
    kind,
    subjects: subjects.map((subject) => {
      const last = nowOf.get(subject.id);
      return {
        ...subject,
        kind,
        position: last?.position ?? null,
        movedAt: last?.movedAt ?? null,
        movedByName: last?.movedByName ?? null,
        weekAgo: thenOf.get(subject.id) ?? null,
      };
    }),
    history: history.map((row) => ({ ...row, kind, name: nameOf.get(row.subjectId) ?? '' })),
  };
}

/**
 * Hill charts: a board's milestones, or with none its open parent issues,
 * placed on a hill by feel. Read by anyone who may read the board, guests
 * included; moved by anyone who may edit its issues. Every move is kept as
 * a snapshot, which is the record: who moved what, where and when.
 */
export async function hillChartRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'hill-charts', limit: MOVES_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['hillCharts.get'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return hillOf(db, workspaceId, project.id);
    },
  );

  serve(
    app,
    contracts['hillCharts.move'],
    { preHandler: [requireAuth, limited, requireMembership(db, 'issue:update')] },
    async (request, { params: { projectId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const subjectId = body.subjectId.toLowerCase();
      const moved = await db.transaction(async (tx) => {
        await holdLock(tx, lockKey(project.id));
        // Only a dot the board shows now: another board's milestone, another
        // workspace's issue, or a parent since closed is refused alike.
        const { kind, subjects } = await hillSubjects(tx, workspaceId, project.id);
        if (kind !== body.kind || !subjects.some((subject) => subject.id === subjectId)) {
          throw ApiError.badRequest('That is not on this board’s hill', 'not_on_hill');
        }
        const [last] = await lastMoves(tx, {
          workspaceId,
          projectId: project.id,
          kind,
          ids: [subjectId],
        });
        if (last?.position === body.position) return false;
        await tx.insert(hillPositions).values({
          workspaceId,
          projectId: project.id,
          subjectId,
          subjectKind: kind,
          position: body.position,
          movedBy: currentUser(request).id,
        });
        return true;
      });
      if (moved) {
        await publishEvent(db, {
          type: 'hill.changed',
          workspaceId,
          projectId: project.id,
          actorId: currentUser(request).id,
        });
      }
      return hillOf(db, workspaceId, project.id);
    },
  );
}

/**
 * Each board's dots as they stand now, by name, for a written update's draft:
 * placed ones only, in the board's order.
 */
export async function hillNow(db: Executor, workspaceId: string, projectId: string) {
  const hill = await hillOf(db, workspaceId, projectId);
  return hill.subjects.flatMap((subject) =>
    subject.position === null ? [] : [{ name: subject.name, position: subject.position }],
  );
}
