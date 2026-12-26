import {
  type AuditActor,
  auditEvents,
  cycles,
  type Database,
  type Executor,
  issues,
  projects,
  projectUpdateDrafts,
  recordAudit,
  releases,
  users,
} from '@robis/database';
import { CLOSED_STATUSES } from '@robis/shared';
import { and, asc, eq, gte, inArray, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { weeksOfBoards } from '../routes/board-week.ts';
import { hillNow } from '../routes/hill-charts.ts';
import { type BoardWeekActivity, draftOf } from './model.ts';

/**
 * Reading a board's week and keeping its draft: the one place both the
 * route (a draft asked for) and the weekly look write drafts, so they read
 * the week the same way.
 */

/** How many started issues a draft names; the rest are counted. */
const STARTED_LISTED = 5;
const WINDOW_DAYS = 7;
const WINDOW_MS = WINDOW_DAYS * 86_400_000;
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

/** `YYYY-MM-DD` this many days after `day`. */
const daysAfter = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Each board's running cycle on `today`, with its issues planned (not canceled) and done. */
function runningCycles(db: Database, workspaceId: string, today: string, projectId?: string) {
  return db
    .select({
      projectId: cycles.projectId,
      name: cycles.name,
      endsOn: cycles.endsOn,
      planned: sql<number>`count(${issues.id}) filter (where ${issues.status} <> 'CANCELED')::int`,
      done: sql<number>`count(${issues.id}) filter (where ${issues.status} = 'DONE')::int`,
    })
    .from(cycles)
    .leftJoin(issues, eq(issues.cycleId, cycles.id))
    .where(
      and(
        eq(cycles.workspaceId, workspaceId),
        projectId ? eq(cycles.projectId, projectId) : undefined,
        lte(cycles.startsOn, today),
        gte(cycles.endsOn, today),
      ),
    )
    .groupBy(cycles.id)
    .orderBy(asc(cycles.endsOn));
}

/** Releases not shipped and due in the coming week, with each board's issues still open in them. */
function releasesDueSoon(db: Database, workspaceId: string, today: string, projectId?: string) {
  const open = alias(issues, 'open_issue');
  return db
    .select({
      projectId: open.projectId,
      name: releases.name,
      targetOn: sql<string>`${releases.targetOn}`,
      open: sql<number>`count(*)::int`,
    })
    .from(releases)
    .innerJoin(open, eq(open.releaseId, releases.id))
    .where(
      and(
        eq(releases.workspaceId, workspaceId),
        isNull(releases.shippedAt),
        gte(releases.targetOn, today),
        lte(releases.targetOn, daysAfter(today, WINDOW_DAYS)),
        notInArray(open.status, [...CLOSED_STATUSES]),
        projectId ? eq(open.projectId, projectId) : undefined,
      ),
    )
    .groupBy(open.projectId, releases.id)
    .orderBy(asc(releases.targetOn));
}

/** Each board's week in a workspace, to `today`, by board; one board's alone with `projectId`. */
export async function boardActivity(
  db: Database,
  workspaceId: string,
  options: { today: string; now: Date; projectId?: string },
): Promise<Map<string, BoardWeekActivity>> {
  const since = new Date(options.now.getTime() - WINDOW_MS);
  const [weeks, started, running, due] = await Promise.all([
    weeksOfBoards(db, workspaceId, options),
    startedIssues(db, workspaceId, since, options.projectId),
    runningCycles(db, workspaceId, options.today, options.projectId),
    releasesDueSoon(db, workspaceId, options.today, options.projectId),
  ]);
  // Where each board's hill stands, for a compact line in its draft.
  const hills = await Promise.all(weeks.map((week) => hillNow(db, workspaceId, week.projectId)));
  return new Map(
    weeks.map((week, at) => {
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
        cycle: running.find((cycle) => cycle.projectId === week.projectId) ?? null,
        releasesDue: due
          .filter((release) => release.projectId === week.projectId)
          .map(({ projectId: _p, ...release }) => release),
        hill: hills[at] ?? [],
      };
      return [week.projectId, activity];
    }),
  );
}

const drafter = alias(users, 'drafter');
const approver = alias(users, 'draft_approver');

/**
 * A draft as the API answers with it: who asked for it by name, not id,
 * and for a workflow's draft its agent, who it is for, and whether the
 * viewer may post it (the approver alone, while they still may approve).
 */
export async function readDraft(
  db: Executor,
  draftId: string,
  viewer?: { id: string; mayPostFor: (approverId: string) => Promise<boolean> },
) {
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
      agentName: drafter.name,
      approverId: projectUpdateDrafts.approverId,
      approverName: approver.name,
      generatedBody: projectUpdateDrafts.generatedBody,
    })
    .from(projectUpdateDrafts)
    .leftJoin(users, eq(users.id, projectUpdateDrafts.preparedBy))
    .leftJoin(drafter, eq(drafter.id, projectUpdateDrafts.agentId))
    .leftJoin(approver, eq(approver.id, projectUpdateDrafts.approverId))
    .where(eq(projectUpdateDrafts.id, draftId));
  if (!row) return null;
  const { approverId, ...draft } = row;
  const canPost =
    !viewer || !approverId || approverId === viewer.id || (await viewer.mayPostFor(approverId));
  return {
    ...draft,
    preparedByName: draft.preparedByName ?? null,
    agentName: draft.agentName ?? null,
    approverName: draft.approverName ?? null,
    canPost,
  };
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
    /** Who asked for it; the system for the weekly look, the agent for a workflow. */
    actor: AuditActor;
    onlyIfNone?: boolean;
    /** A workflow's draft: its agent, and the person it is for. */
    forApprover?: { agentId: string; approverId: string };
  },
): Promise<string | null> {
  const draft = draftOf(input.activity, input.weekEndsOn);
  const values = {
    weekEndsOn: input.weekEndsOn,
    health: draft.health,
    reason: draft.reason,
    body: draft.body,
    counts: draft.counts,
    // An agent's draft names the agent separately; preparedBy is for a person who asked.
    preparedBy: input.forApprover ? null : input.actor.id,
    preparedAt: new Date(),
    // Written again, the week reads anew: earlier generated wording no longer fits.
    generatedBody: null,
    ...(input.forApprover ?? {}),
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
