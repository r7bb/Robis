import { CLOSED_STATUSES } from '@robis/shared';
import {
  and,
  arrayContains,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { projectRowVisibleTo } from './board-access.ts';
import type { Executor } from './index.ts';
import { queueWeeklySummaryMail } from './mail-jobs.ts';
import { DIGEST_HOUR_UTC } from './notification-email.ts';
import { heldByTwoFactor, memberNow } from './queries.ts';
import {
  issues,
  projects,
  timeEntries,
  users,
  weeklySummaries,
  workspaceMembers,
  workspaces,
} from './schema.ts';
import { triageWatcher } from './triage-rota.ts';

/**
 * The Monday summary: for someone who asked for it, what they finished in
 * the last week, what of theirs is due in the next or overdue, and any
 * board whose triage is theirs to watch this week. Read from the work as it
 * stands when it is sent; nothing is sent to any model.
 */

const MONDAY = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back "finished" and how far ahead "due" look. */
const WINDOW_DAYS = 7;
/** Issues named per list: the rest are counted, with a link to see them. */
export const WEEKLY_LISTED = 5;
const CLOSED = CLOSED_STATUSES;
/** How long a sent summary's record is kept: long past the week it guards. */
const KEEP_DAYS = 30;

export type WeeklyIssue = { id: string; key: string; title: string; dueOn: string | null };
export type WeeklyTriage = { projectId: string; project: string; waiting: number };
export type WeeklyWorkspace = {
  id: string;
  name: string;
  finished: { count: number; issues: WeeklyIssue[] };
  due: { count: number; issues: WeeklyIssue[] };
  triage: WeeklyTriage[];
  /** Time they logged here in the week, in minutes. */
  loggedMinutes: number;
};

const utcDay = (at: Date) => at.toISOString().slice(0, 10);

/**
 * Queue this week's summary for everyone who wants one and has not had it,
 * once Monday's digest hour has come (UTC). Run hourly, with the digests.
 * Only a confirmed address, only a person's own account. Returns how many.
 */
export async function scanWeeklySummaries(db: Executor, now = new Date()): Promise<number> {
  if (now.getUTCDay() !== MONDAY || now.getUTCHours() < DIGEST_HOUR_UTC) return 0;
  const week = utcDay(now);
  const due = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.weeklySummary, true),
        eq(users.kind, 'human'),
        isNotNull(users.emailVerifiedAt),
        isNull(users.deletedAt),
        sql`not exists (select 1 from ${weeklySummaries} w where w.user_id = ${users.id} and w.week = ${week})`,
      ),
    );
  for (const { id } of due) await queueWeeklySummaryMail(db, id, week);
  return due.length;
}

/** Claim one person's summary for a week: true if it is still to be sent. */
export async function claimWeeklySummary(
  db: Executor,
  userId: string,
  week: string,
): Promise<boolean> {
  await db.insert(weeklySummaries).values({ userId, week }).onConflictDoNothing();
  const [row] = await db
    .select({ sentAt: weeklySummaries.sentAt })
    .from(weeklySummaries)
    .where(and(eq(weeklySummaries.userId, userId), eq(weeklySummaries.week, week)));
  return Boolean(row && !row.sentAt);
}

/** The week's summary went, or had nothing to say: never again this week. */
export async function markWeeklySummarySent(db: Executor, userId: string, week: string) {
  await db
    .update(weeklySummaries)
    .set({ sentAt: new Date() })
    .where(and(eq(weeklySummaries.userId, userId), eq(weeklySummaries.week, week)));
}

/** Records of weeks long past. Returns how many went. */
export async function pruneWeeklySummaries(db: Executor, now = new Date()): Promise<number> {
  const gone = await db
    .delete(weeklySummaries)
    .where(lt(weeklySummaries.createdAt, new Date(now.getTime() - KEEP_DAYS * DAY_MS)))
    .returning({ userId: weeklySummaries.userId });
  return gone.length;
}

const listed = {
  id: issues.id,
  key: sql<string>`${projects.key} || '-' || ${issues.number}`,
  title: issues.title,
  dueOn: issues.dueOn,
};

/** What they finished in the week before `now`, newest first. */
async function finishedIn(db: Executor, workspaceId: string, userId: string, now: Date) {
  const where = and(
    eq(issues.workspaceId, workspaceId),
    eq(issues.assigneeId, userId),
    eq(issues.status, 'DONE'),
    gte(issues.completedAt, new Date(now.getTime() - WINDOW_DAYS * DAY_MS)),
    eq(projects.archived, false),
    // Not from a private board they have since come off (board-access.ts).
    projectRowVisibleTo(userId),
  );
  return listAndCount(db, where, desc(issues.completedAt));
}

/** Theirs, still open, due within the coming week or already past it: soonest first. */
async function dueIn(db: Executor, workspaceId: string, userId: string, now: Date) {
  const where = and(
    eq(issues.workspaceId, workspaceId),
    eq(issues.assigneeId, userId),
    notInArray(issues.status, [...CLOSED]),
    isNotNull(issues.dueOn),
    lte(issues.dueOn, utcDay(new Date(now.getTime() + WINDOW_DAYS * DAY_MS))),
    eq(projects.archived, false),
    projectRowVisibleTo(userId),
  );
  return listAndCount(db, where, asc(issues.dueOn));
}

async function listAndCount(
  db: Executor,
  where: ReturnType<typeof and>,
  order: ReturnType<typeof asc>,
): Promise<{ count: number; issues: WeeklyIssue[] }> {
  const [rows, [total]] = await Promise.all([
    db
      .select(listed)
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(where)
      .orderBy(order, asc(issues.number))
      .limit(WEEKLY_LISTED),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(where),
  ]);
  return { count: total?.count ?? 0, issues: rows };
}

/** Minutes they logged in the workspace over the week's seven days, today among them. */
async function loggedIn(db: Executor, workspaceId: string, userId: string, now: Date) {
  const [row] = await db
    .select({ minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int` })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.workspaceId, workspaceId),
        eq(timeEntries.userId, userId),
        gte(timeEntries.spentOn, utcDay(new Date(now.getTime() - (WINDOW_DAYS - 1) * DAY_MS))),
      ),
    );
  return row?.minutes ?? 0;
}

/** Boards whose triage is theirs to watch this week, each with what waits in it now. */
async function triageWeeks(
  db: Executor,
  workspaceId: string,
  userId: string,
  now: Date,
): Promise<WeeklyTriage[]> {
  const boards = await db
    .select({
      id: projects.id,
      name: projects.name,
      triageRota: projects.triageRota,
      triageRotaFrom: projects.triageRotaFrom,
    })
    .from(projects)
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        eq(projects.triageEnabled, true),
        eq(projects.archived, false),
        arrayContains(projects.triageRota, [userId]),
        projectRowVisibleTo(userId),
      ),
    )
    .orderBy(asc(projects.name));
  const mine: WeeklyTriage[] = [];
  for (const board of boards) {
    const watcher = await triageWatcher(db, workspaceId, board, utcDay(now));
    if (watcher?.id !== userId) continue;
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(issues)
      .where(
        and(
          eq(issues.projectId, board.id),
          isNotNull(issues.triageEnteredAt),
          or(isNull(issues.triageSnoozedUntil), lte(issues.triageSnoozedUntil, now)),
        ),
      );
    mine.push({ projectId: board.id, project: board.name, waiting: row?.count ?? 0 });
  }
  return mine;
}

/**
 * One person's week, workspace by workspace, leaving out any workspace with
 * nothing to say and any that requires two-factor while they have none.
 * Empty when there is nothing anywhere: then no email is sent.
 */
export async function weekOf(
  db: Executor,
  userId: string,
  now = new Date(),
): Promise<WeeklyWorkspace[]> {
  const memberships = await db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(and(eq(workspaceMembers.userId, userId), memberNow()))
    .orderBy(asc(workspaces.name));
  const week: WeeklyWorkspace[] = [];
  for (const workspace of memberships) {
    if (await heldByTwoFactor(db, userId, workspace.id)) continue;
    const [finished, due, triage, loggedMinutes] = await Promise.all([
      finishedIn(db, workspace.id, userId, now),
      dueIn(db, workspace.id, userId, now),
      triageWeeks(db, workspace.id, userId, now),
      loggedIn(db, workspace.id, userId, now),
    ]);
    if (finished.count === 0 && due.count === 0 && triage.length === 0 && loggedMinutes === 0) {
      continue;
    }
    week.push({ ...workspace, finished, due, triage, loggedMinutes });
  }
  return week;
}
