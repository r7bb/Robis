import {
  agentRuns,
  type Database,
  issuePullRequests,
  issues,
  notify,
  projects,
  REVIEW_CHASE_STAGES,
  reviewChases,
  users,
  workflows,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { REVIEW_CHASE } from '@robis/shared';
import { and, eq, exists, gte, inArray, isNull, lte, ne, notExists, or, sql } from 'drizzle-orm';
import type { JobHandler } from '../runner.ts';
import { runWorkflow, type WorkflowOptions, type WorkflowRun } from './run.ts';

/**
 * The stale review chaser (agent workflows, slice 4). Once a day in each
 * workspace that turned it on, it looks for issues in review, or with a
 * linked pull request still open, that have not changed for three working
 * days. Day 3, a nudge to the assignee; day 5, a comment naming them; day
 * 7, an inbox entry for the board's approver. Each step once in a spell
 * (the issue's time unchanged): when the issue moves, it starts again from
 * nothing. One chase per issue in three days and five a person a day, and
 * the nudge and the entry go through notifications, so each person's
 * settings and quiet hours apply.
 */

type Stage = (typeof REVIEW_CHASE_STAGES)[number];

const DAY_MS = 86_400_000;
/** Issues looked at in one workspace's day, at most: the oldest first. */
const CANDIDATES_PER_DAY = 200;

/** Monday to Friday after `from`'s day, up to and including `now`'s (UTC). */
export function workingDaysSince(from: Date, now: Date): number {
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let days = 0;
  for (let at = start + DAY_MS; at <= end; at += DAY_MS) {
    const weekday = new Date(at).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

export type Candidate = {
  issueId: string;
  issueKey: string;
  title: string;
  projectId: string;
  /** The issue's last change: the spell starts here. */
  spellFrom: Date;
  inReview: boolean;
  openPullRequest: boolean;
  assignee: { id: string; name: string; username: string } | null;
  approver: { id: string; name: string } | null;
};

export type Chase = { candidate: Candidate; stage: Stage; personId: string; days: number };

/** What has been done already: stages in each issue's spell, its last chase, each person's today. */
export type ChaseRecord = {
  done: ReadonlyMap<string, ReadonlySet<Stage>>;
  lastChasedAt: ReadonlyMap<string, Date>;
  sentToday: ReadonlyMap<string, number>;
};

/** Who a stage is for, if anyone. */
function personFor(candidate: Candidate, stage: Stage): string | null {
  return stage === 'approver' ? (candidate.approver?.id ?? null) : (candidate.assignee?.id ?? null);
}

/** The next stage of one issue's spell that is due and has someone to tell. */
function nextStage(candidate: Candidate, days: number, done: ReadonlySet<Stage>) {
  for (const stage of REVIEW_CHASE_STAGES) {
    if (done.has(stage)) continue;
    if (days < REVIEW_CHASE.days[stage]) return null;
    const personId = personFor(candidate, stage);
    if (personId) return { stage, personId };
  }
  return null;
}

/** Today's chases, in the order given (oldest change first), within the bounds. */
export function planChases(candidates: readonly Candidate[], record: ChaseRecord, now: Date) {
  const sent = new Map(record.sentToday);
  const gapFrom = now.getTime() - REVIEW_CHASE.issueGapDays * DAY_MS;
  const plan: Chase[] = [];
  for (const candidate of candidates) {
    const days = workingDaysSince(candidate.spellFrom, now);
    if (days < REVIEW_CHASE.days.nudge) continue;
    const last = record.lastChasedAt.get(candidate.issueId);
    if (last && last.getTime() > gapFrom) continue;
    const next = nextStage(candidate, days, record.done.get(candidate.issueId) ?? new Set());
    if (!next) continue;
    const count = sent.get(next.personId) ?? 0;
    if (count >= REVIEW_CHASE.perPersonPerDay) continue;
    sent.set(next.personId, count + 1);
    plan.push({ candidate, ...next, days });
  }
  return plan;
}

/** Why it is being chased, in a clause. */
function waiting(chase: Chase): string {
  const where = chase.candidate.inReview ? 'in review' : 'with its pull request open';
  const pr =
    chase.candidate.inReview && chase.candidate.openPullRequest
      ? ', its pull request still open'
      : '';
  return `${where} for ${chase.days} working days with no change${pr}`;
}

/** The words of each step: plain, and clear that it stops when the issue moves. */
export function chaseText(chase: Chase): string {
  const { candidate } = chase;
  switch (chase.stage) {
    case 'nudge':
      return `Waiting ${waiting(chase)}. Can it move on?`;
    case 'comment': {
      // A username mentions its owner, and so their own notification settings apply.
      const who = candidate.assignee ? `@${candidate.assignee.username}` : 'Whoever has this';
      return `${who}, this has been ${waiting(chase)}. Can it move on, or does it need someone else to look? (The review chaser, a workflow. It stops once the issue moves.)`;
    }
    case 'approver': {
      const named = candidate.assignee
        ? `${candidate.assignee.name} was nudged and named`
        : 'Nobody is assigned';
      return `Waiting ${waiting(chase)}. ${named}; it may need you.`;
    }
  }
}

/** Issues of one workspace that could be due a chase: unchanged three days or more. */
async function candidatesOf(db: Database, workspaceId: string, now: Date): Promise<Candidate[]> {
  const openPr = db
    .select({ one: sql`1` })
    .from(issuePullRequests)
    .where(
      and(
        eq(issuePullRequests.issueId, issues.id),
        inArray(issuePullRequests.state, ['open', 'draft']),
      ),
    );
  const rows = await db
    .select({
      issueId: issues.id,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      updatedAt: issues.updatedAt,
      projectId: projects.id,
      projectKey: projects.key,
      approverId: projects.workflowApproverId,
      assigneeId: issues.assigneeId,
      openPullRequest: sql<boolean>`${exists(openPr)}`,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(projects.archived, false),
        isNull(issues.triageEnteredAt),
        lte(issues.updatedAt, new Date(now.getTime() - REVIEW_CHASE.days.nudge * DAY_MS)),
        or(
          eq(issues.status, 'IN_REVIEW'),
          and(inArray(issues.status, ['TODO', 'IN_PROGRESS']), exists(openPr)),
        ),
      ),
    )
    .orderBy(issues.updatedAt)
    .limit(CANDIDATES_PER_DAY);
  const people = await ablePeople(db, workspaceId, [
    ...rows.flatMap((row) => [row.assigneeId, row.approverId]).filter((id) => id !== null),
  ]);
  return rows.map((row) => {
    const assignee = row.assigneeId ? people.get(row.assigneeId) : undefined;
    const approver = row.approverId ? people.get(row.approverId) : undefined;
    return {
      issueId: row.issueId,
      issueKey: `${row.projectKey}-${row.number}`,
      title: row.title,
      projectId: row.projectId,
      spellFrom: row.updatedAt,
      inReview: row.status === 'IN_REVIEW',
      openPullRequest: row.openPullRequest,
      assignee: assignee ?? null,
      approver: approver ? { id: approver.id, name: approver.name } : null,
    };
  });
}

/** Of these people, those still here who can act: a person, not a guest. */
async function ablePeople(db: Database, workspaceId: string, ids: readonly string[]) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map<string, { id: string; name: string; username: string }>();
  const rows = await db
    .select({ id: users.id, name: users.name, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, unique),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
        ne(workspaceMembers.role, 'GUEST'),
      ),
    );
  return new Map(rows.map((row) => [row.id, row]));
}

const startOfDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** What the chaser already did for these issues and people. */
async function recordOf(
  db: Database,
  workspaceId: string,
  candidates: readonly Candidate[],
  now: Date,
): Promise<ChaseRecord> {
  const ids = candidates.map((c) => c.issueId);
  const people = [
    ...new Set(candidates.flatMap((c) => [c.assignee?.id, c.approver?.id]).filter(Boolean)),
  ] as string[];
  const [rows, today] = await Promise.all([
    ids.length
      ? db
          .select({
            issueId: reviewChases.issueId,
            spellFrom: reviewChases.spellFrom,
            stage: reviewChases.stage,
            createdAt: reviewChases.createdAt,
          })
          .from(reviewChases)
          .where(and(eq(reviewChases.workspaceId, workspaceId), inArray(reviewChases.issueId, ids)))
      : [],
    people.length
      ? db
          .select({ personId: reviewChases.personId, n: sql<number>`count(*)::int` })
          .from(reviewChases)
          .where(
            and(
              inArray(reviewChases.personId, people),
              gte(reviewChases.createdAt, startOfDay(now)),
            ),
          )
          .groupBy(reviewChases.personId)
      : [],
  ]);
  const spellOf = new Map(candidates.map((c) => [c.issueId, c.spellFrom.getTime()]));
  const done = new Map<string, Set<Stage>>();
  const lastChasedAt = new Map<string, Date>();
  for (const row of rows) {
    const last = lastChasedAt.get(row.issueId);
    if (!last || row.createdAt > last) lastChasedAt.set(row.issueId, row.createdAt);
    // Only this spell's steps count: one from before the issue last moved is done with.
    if (row.spellFrom.getTime() !== spellOf.get(row.issueId)) continue;
    done.set(row.issueId, new Set([...(done.get(row.issueId) ?? []), row.stage]));
  }
  const sentToday = new Map(
    today.flatMap((row) => (row.personId ? [[row.personId, row.n] as const] : [])),
  );
  return { done, lastChasedAt, sentToday };
}

/** Make one chase, then note it; a retried run makes the same one once. */
async function chase(db: Database, run: WorkflowRun, item: Chase) {
  const { candidate, stage, personId } = item;
  const key = `review_chase:${candidate.issueId}:${candidate.spellFrom.getTime()}:${stage}`;
  if (stage === 'comment') {
    await run.write('comment', {
      issueId: candidate.issueId,
      body: chaseText(item),
      idempotencyKey: key,
    });
  } else {
    run.wrote();
    await notify(db, [
      {
        userId: personId,
        workspaceId: run.workspaceId,
        actorId: run.agentId,
        kind: 'review_chase',
        entityType: 'issue',
        entityId: candidate.issueId,
        dedupeKey: key,
        payload: {
          issueId: candidate.issueId,
          issueKey: candidate.issueKey,
          issueTitle: candidate.title,
          stage,
          body: chaseText(item),
        },
      },
    ]);
  }
  await db
    .insert(reviewChases)
    .values({
      workspaceId: run.workspaceId,
      issueId: candidate.issueId,
      spellFrom: candidate.spellFrom,
      stage,
      personId,
    })
    .onConflictDoNothing();
}

/** Workspaces whose chaser may look today and has not: on, not paused, not a sandbox. */
async function workspacesToLook(db: Database, now: Date) {
  const looked = db
    .select({ one: sql`1` })
    .from(agentRuns)
    .where(
      and(
        eq(agentRuns.workspaceId, workflows.workspaceId),
        eq(agentRuns.source, 'workflow:stale_reviews'),
        sql`${agentRuns.runKey} like 'token:%'`,
        gte(agentRuns.startedAt, startOfDay(now)),
      ),
    );
  const rows = await db
    .select({ workspaceId: workflows.workspaceId })
    .from(workflows)
    .innerJoin(workspaces, eq(workspaces.id, workflows.workspaceId))
    .innerJoin(users, eq(users.id, workspaces.createdBy))
    .where(
      and(
        eq(workflows.key, 'stale_reviews'),
        eq(workflows.enabled, true),
        isNull(workflows.pausedAt),
        eq(workspaces.workflowsPaused, false),
        isNull(users.sandboxUntil),
        notExists(looked),
      ),
    );
  return rows.map((row) => row.workspaceId);
}

/** One day's look across every workspace that wants one; returns the chases made. */
export async function scanStaleReviews(
  db: Database,
  options: WorkflowOptions,
  now: Date = new Date(),
): Promise<number> {
  if (now.getUTCHours() < REVIEW_CHASE.fromHourUtc) return 0;
  let made = 0;
  for (const workspaceId of await workspacesToLook(db, now)) {
    const candidates = await candidatesOf(db, workspaceId, now);
    const plan = planChases(candidates, await recordOf(db, workspaceId, candidates, now), now);
    // Nothing due: no run, no token, and the next hour looks again.
    if (plan.length === 0) continue;
    await runWorkflow(
      db,
      options,
      { workspaceId, key: 'stale_reviews' },
      async (run) => {
        for (const item of plan) {
          await chase(db, run, item);
          made += 1;
        }
      },
      now,
    );
  }
  return made;
}

export function staleReviewsHandler(options: WorkflowOptions): JobHandler {
  return async (_payload, { db }) => {
    await scanStaleReviews(db, options);
  };
}
