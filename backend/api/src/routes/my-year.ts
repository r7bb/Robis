import {
  auditEntryVisibleTo,
  auditEvents,
  boardVisibleTo,
  comments,
  type Database,
  issues,
  issueVisibleTo,
  messages,
  posts,
  projects,
  storiesOnSql,
  workspaces,
} from '@robis/database';
import { canonicalZone, contracts } from '@robis/shared';
import { and, eq, like, notInArray, or, type SQL, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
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
import { PROFILE_ACTIVITY_HIDDEN, profileActivityPatterns } from '../profile-activity.ts';

/** Projects the year in review names. */
const TOP_PROJECTS = 3;
/** Years in review one person may open in a minute: each is a handful of counts. */
const YEARS_PER_MINUTE = 30;

/**
 * The year in review: your own year in this workspace, counted from what
 * is already kept (the trail, issues, comments, messages and posts), on
 * your calendar. Only ever the asker's own; nobody can ask for anyone
 * else's, so nothing here is new about anyone. Nothing is stored.
 */
export async function myYearRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const limit = rateLimit({ name: 'my-year', limit: YEARS_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['profiles.myYear'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), limit] },
    async (request, { query }) => {
      const { workspaceId, role } = currentMembership(request);
      // The zone's canonical name: the runtime and Postgres agree on it.
      const zone = canonicalZone(query.tz ?? 'UTC');
      if (!zone) throw ApiError.badRequest('That is not a time zone', 'bad_time_zone');
      const year = query.year ?? yearIn(zone);
      const patterns = profileActivityPatterns(role, await storiesOn(db, workspaceId));
      const me = currentUser(request).id;
      const [days, counts] = await Promise.all([
        daysOf(db, workspaceId, me, zone, year, patterns),
        yearCounts(db, { workspaceId, me, zone, year }),
      ]);
      return { year, days, ...counts };
    },
  );
}

type Asker = { workspaceId: string; me: string; zone: string; year: number };

/** Your counts for the year, side by side. */
async function yearCounts(db: Database, { workspaceId, me, zone, year }: Asker) {
  const within = inYear(zone, year);
  const mine = <T extends typeof comments | typeof messages | typeof posts>(table: T, also?: SQL) =>
    countWhere(
      db,
      table,
      and(
        eq(table.workspaceId, workspaceId),
        eq(table.authorId, me),
        within(table.createdAt),
        also,
      ),
    );
  const [finished, projects, opened, documents, commentCount, messageCount, postCount] =
    await Promise.all([
      countWhere(db, issues, finishedBy(workspaceId, me, within)),
      topProjects(db, workspaceId, me, within),
      countEvents(db, workspaceId, me, 'issue.created', within),
      countEvents(db, workspaceId, me, 'document.created', within),
      // Only on boards you may still read: a private board you came off counts for nothing here.
      mine(comments, issueVisibleTo(me, comments.issueId)),
      mine(messages),
      mine(posts),
    ]);
  return {
    finished,
    opened,
    comments: commentCount,
    messages: messageCount,
    documents,
    posts: postCount,
    projects,
  };
}

/** Issues assigned to you and finished in the year. */
function finishedBy(workspaceId: string, me: string, within: (column: PgColumn) => SQL) {
  return and(
    eq(issues.workspaceId, workspaceId),
    eq(issues.assigneeId, me),
    eq(issues.status, 'DONE'),
    within(issues.completedAt),
    boardVisibleTo(me, issues.projectId),
  );
}

/** The year it is now in `zone`. */
function yearIn(zone: string): number {
  return Number(new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric' }).format());
}

/**
 * A condition that a timestamp falls in `year` on `zone`'s calendar: from
 * its first midnight to the next year's, as that zone's clocks show them.
 */
function inYear(zone: string, year: number) {
  const start = `${year}-01-01 00:00:00`;
  const end = `${year + 1}-01-01 00:00:00`;
  return (column: PgColumn): SQL =>
    sql`${column} >= (${start}::timestamp at time zone ${zone}) and ${column} < (${end}::timestamp at time zone ${zone})`;
}

async function storiesOn(db: Database, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: storiesOnSql })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.on ?? false;
}

async function countWhere(
  db: Database,
  table: typeof issues | typeof comments | typeof messages | typeof posts,
  where: SQL | undefined,
): Promise<number> {
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(table).where(where);
  return row?.count ?? 0;
}

async function countEvents(
  db: Database,
  workspaceId: string,
  me: string,
  eventType: string,
  within: (column: PgColumn) => SQL,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.actorId, me),
        eq(auditEvents.eventType, eventType),
        within(auditEvents.createdAt),
        auditEntryVisibleTo(me, workspaceId),
      ),
    );
  return row?.count ?? 0;
}

/** The projects you finished most issues in this year, most first. */
function topProjects(
  db: Database,
  workspaceId: string,
  me: string,
  within: (column: PgColumn) => SQL,
) {
  const finished = sql<number>`count(*)::int`;
  return db
    .select({ id: projects.id, name: projects.name, finished })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(finishedBy(workspaceId, me, within))
    .groupBy(projects.id, projects.name)
    .orderBy(sql`count(*) desc`, projects.name)
    .limit(TOP_PROJECTS);
}

/**
 * Your days this year with something done, of the kinds your own profile
 * shows, on your calendar: the same counting as the profile's grid.
 */
function daysOf(
  db: Database,
  workspaceId: string,
  me: string,
  zone: string,
  year: number,
  patterns: string[],
) {
  if (patterns.length === 0) return Promise.resolve([]);
  const day = sql<string>`to_char(${auditEvents.createdAt} at time zone ${zone}, 'YYYY-MM-DD')`;
  return (
    db
      .select({ day, count: sql<number>`count(*)::int` })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspaceId),
          eq(auditEvents.actorId, me),
          inYear(zone, year)(auditEvents.createdAt),
          or(...patterns.map((pattern) => like(auditEvents.eventType, pattern))),
          notInArray(auditEvents.eventType, [...PROFILE_ACTIVITY_HIDDEN]),
          auditEntryVisibleTo(me, workspaceId),
        ),
      )
      // By position, as the profile's grid does: the zone is a parameter.
      .groupBy(sql`1`)
      .orderBy(sql`1`)
  );
}
