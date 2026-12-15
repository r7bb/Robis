import {
  type AuditActor,
  auditEvents,
  type Database,
  type Executor,
  issues,
  projects,
  projectUpdateDrafts,
  recordAudit,
  users,
} from '@robis/database';
import { and, asc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { weeksOfBoards } from '../routes/board-week.ts';
import { type BoardWeekActivity, draftOf } from './model.ts';

/**
 * Reading a board's week and keeping its draft: the one place both the
 * route (a draft asked for) and the weekly look write drafts, so they read
 * the week the same way.
 */

/** How many started issues a draft names; the rest are counted. */
const STARTED_LISTED = 5;
const WINDOW_MS = 7 * 86_400_000;
const STARTED_STATUSES = ['IN_PROGRESS', 'IN_REVIEW'] as const;

/**
 * Issues started in the seven days: in progress or in review now, and
 * either filed in the week or moved into progress in it (from the trail's
 * status moves, one probe of their partial index per issue).
 */
function startedIssues(db: Database, workspaceId: string, since: Date, projectId?: string) {
  const movedIn = db
    .select({ one: sql`1` })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityId, issues.id),
        eq(auditEvents.eventType, 'issue.status_changed'),
        gte(auditEvents.createdAt, since),
        sql`${auditEvents.payload}::jsonb ->> 'to' = 'IN_PROGRESS'`,
      ),
    );
  return db
    .select({
      projectId: issues.projectId,
      key: sql<string>`${projects.key} || '-' || ${issues.number}`,
      title: issues.title,
      dueOn: issues.dueOn,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(projects.archived, false),
        isNull(issues.triageEnteredAt),
        projectId ? eq(issues.projectId, projectId) : undefined,
        inArray(issues.status, [...STARTED_STATUSES]),
        gte(issues.updatedAt, since),
        or(gte(issues.createdAt, since), sql`exists (${movedIn})`),
      ),
    )
    .orderBy(asc(issues.number));
}

/** Each board's week in a workspace, to `today`, by board; one board's alone with `projectId`. */
export async function boardActivity(
  db: Database,
  workspaceId: string,
  options: { today: string; now: Date; projectId?: string },
): Promise<Map<string, BoardWeekActivity>> {
  const since = new Date(options.now.getTime() - WINDOW_MS);
  const [weeks, started] = await Promise.all([
    weeksOfBoards(db, workspaceId, options),
    startedIssues(db, workspaceId, since, options.projectId),
  ]);
  return new Map(
    weeks.map((week) => {
      const mine = started.filter((row) => row.projectId === week.projectId);
      const activity: BoardWeekActivity = {
        shipped: week.shipped,
        slipped: week.slipped,
        blocked: week.blocked,
        started: {
          count: mine.length,
          issues: mine.slice(0, STARTED_LISTED).map(({ projectId: _p, ...issue }) => issue),
        },
        filed: week.filed,
        loggedMinutes: week.loggedMinutes,
      };
      return [week.projectId, activity];
    }),
  );
}

/** A draft as the API answers with it: who asked for it by name, not id. */
export async function readDraft(db: Executor, draftId: string) {
  const [row] = await db
    .select({
      id: projectUpdateDrafts.id,
      projectId: projectUpdateDrafts.projectId,
      weekEndsOn: projectUpdateDrafts.weekEndsOn,
      health: projectUpdateDrafts.health,
      reason: projectUpdateDrafts.reason,
      body: projectUpdateDrafts.body,
      counts: projectUpdateDrafts.counts,
      preparedByName: users.name,
      preparedAt: projectUpdateDrafts.preparedAt,
    })
    .from(projectUpdateDrafts)
    .leftJoin(users, eq(users.id, projectUpdateDrafts.preparedBy))
    .where(eq(projectUpdateDrafts.id, draftId));
  return row ? { ...row, preparedByName: row.preparedByName ?? null } : null;
}

/**
 * Write a board's draft for the week to `weekEndsOn`: the one waiting is
 * written over (asked for again, it reads the week as it is now), else a
 * new one waits. With `onlyIfNone`, as the weekly look asks, a board that
 * already has one waiting keeps it untouched. Returns the draft's id, or
 * null when one was already waiting and kept.
 */
export async function writeDraft(
  db: Database,
  input: {
    workspaceId: string;
    projectId: string;
    weekEndsOn: string;
    activity: BoardWeekActivity;
    /** Who asked for it; the system for the weekly look. */
    actor: AuditActor;
    onlyIfNone?: boolean;
  },
): Promise<string | null> {
  const draft = draftOf(input.activity, input.weekEndsOn);
  const values = {
    weekEndsOn: input.weekEndsOn,
    health: draft.health,
    reason: draft.reason,
    body: draft.body,
    counts: draft.counts,
    preparedBy: input.actor.id,
    preparedAt: new Date(),
  };
  return db.transaction(async (tx) => {
    const [made] = await tx
      .insert(projectUpdateDrafts)
      .values({ workspaceId: input.workspaceId, projectId: input.projectId, ...values })
      .onConflictDoNothing({
        target: projectUpdateDrafts.projectId,
        where: sql`${projectUpdateDrafts.status} = 'pending'`,
      })
      .returning({ id: projectUpdateDrafts.id });
    let id = made?.id ?? null;
    if (!id && !input.onlyIfNone) {
      const [redone] = await tx
        .update(projectUpdateDrafts)
        .set(values)
        .where(
          and(
            eq(projectUpdateDrafts.projectId, input.projectId),
            eq(projectUpdateDrafts.status, 'pending'),
          ),
        )
        .returning({ id: projectUpdateDrafts.id });
      id = redone?.id ?? null;
    }
    if (!id) return null;
    await recordAudit(tx, input.actor, {
      workspaceId: input.workspaceId,
      entityType: 'project',
      entityId: input.projectId,
      eventType: 'project.update_drafted',
      payload: { draftId: id, health: draft.health, ...draft.counts },
    });
    return id;
  });
}
