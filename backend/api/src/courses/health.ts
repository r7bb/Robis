import {
  auditEvents,
  charterAgreements,
  checkinResponses,
  checkinRounds,
  courseConsents,
  courseTeams,
  decisions,
  type Executor,
  issues,
  projects,
  users,
  workspaceCharters,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  COURSE_CONSENT_VERSION,
  can,
  ROLES,
  type TeamHealth,
  type TeamHealthFacts,
  teamHealthOf,
} from '@robis/shared';
import { and, count, desc, eq, inArray, isNotNull, lt, max, or, type SQL, sql } from 'drizzle-orm';
import { TEAM_ROLES } from '../course/store.ts';
import { decisionVisibleTo } from '../decisions/store.ts';

/**
 * A team's health at a glance (`team-health.ts`), for a course's teams at
 * once: one query per signal, whatever the number of teams, and each
 * answer about the team as a whole, counting only the people in it who
 * said yes to course mode. Nothing here reads a name, and nothing
 * read leaves but a state and a date. The caller has already kept the
 * teams to the ones the reader may see; teams not in course mode are left
 * out here, as their observer reads are.
 */

/** The roles asked to agree to a charter: a member's and up, never a guest's. */
const CHARTER_ROLES = ROLES.filter((role) => can(role, 'charter:agree'));

/**
 * No account has this id, so it is on no private board: a decision kept on
 * one is left out, as it is for an instructor, who is on none, and the
 * team sees the same signals its instructors do.
 */
const ON_NO_BOARD = '00000000-0000-0000-0000-000000000000';

type Rounds = Map<string, NonNullable<TeamHealthFacts['round']>>;
type Charters = Map<string, NonNullable<TeamHealthFacts['charter']>>;
type Latest = Map<string, Date>;

/**
 * Whether the person is in the team and said yes to course mode, as the
 * words read now: the only people any signal counts. Given columns as
 * `${table}.column`, so they stay qualified inside the subquery.
 */
function saidYes(workspaceId: SQL, userId: SQL): SQL {
  const roles = sql.join(
    TEAM_ROLES.map((role) => sql`${role}`),
    sql`, `,
  );
  return sql`exists (select 1 from ${workspaceMembers} sy_m
    join ${users} sy_u on sy_u.id = sy_m.user_id
    join ${courseConsents} sy_c
      on sy_c.workspace_id = sy_m.workspace_id and sy_c.user_id = sy_m.user_id
    where sy_m.workspace_id = ${workspaceId} and sy_m.user_id = ${userId}
      and sy_m.role::text in (${roles})
      and sy_u.kind = 'human' and sy_u.deleted_at is null
      and sy_c.answer = 'yes' and sy_c.version = ${COURSE_CONSENT_VERSION})`;
}

/** Of these teams, the ones in course mode. */
async function inCourseMode(db: Executor, workspaceIds: readonly string[]) {
  const rows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(inArray(workspaces.id, [...workspaceIds]), eq(workspaces.courseMode, true)));
  return rows.map((row) => row.id);
}

/** How many in each team said yes. */
async function agreedCounts(db: Executor, ids: string[]): Promise<Map<string, number>> {
  const rows = await db
    .select({ workspaceId: workspaceMembers.workspaceId, n: count() })
    .from(workspaceMembers)
    .where(
      and(
        inArray(workspaceMembers.workspaceId, ids),
        saidYes(sql`${workspaceMembers}.workspace_id`, sql`${workspaceMembers}.user_id`),
      ),
    )
    .groupBy(workspaceMembers.workspaceId);
  return new Map(rows.map((row) => [row.workspaceId, row.n]));
}

/** Each team's last round that is over, and how many who said yes answered it. */
async function lastRounds(db: Executor, ids: string[]): Promise<Rounds> {
  const last = db.$with('last_round').as(
    db
      .selectDistinctOn([checkinRounds.workspaceId], {
        workspaceId: checkinRounds.workspaceId,
        roundId: checkinRounds.id,
        closesAt: checkinRounds.closesAt,
      })
      .from(checkinRounds)
      .where(
        and(
          inArray(checkinRounds.workspaceId, ids),
          or(isNotNull(checkinRounds.closedAt), lt(checkinRounds.closesAt, sql`now()`)),
        ),
      )
      .orderBy(checkinRounds.workspaceId, desc(checkinRounds.opensAt)),
  );
  const rows = await db
    .with(last)
    .select({
      workspaceId: last.workspaceId,
      closesAt: last.closesAt,
      answered: sql<number>`count(${checkinResponses.userId})::int`,
    })
    .from(last)
    .leftJoin(
      checkinResponses,
      and(
        eq(checkinResponses.roundId, last.roundId),
        saidYes(sql`${checkinResponses}.workspace_id`, sql`${checkinResponses}.user_id`),
      ),
    )
    .groupBy(last.workspaceId, last.closesAt);
  return new Map(rows.map(({ workspaceId, ...round }) => [workspaceId, round]));
}

/**
 * Each team's charter, with how many who said yes are asked to agree and
 * how many of them agreed to its words as last asked. The words
 * themselves are not read: the version asked is the one the team was told
 * about.
 */
async function charters(db: Executor, ids: string[]): Promise<Charters> {
  const rows = await db
    .select({
      workspaceId: workspaceCharters.workspaceId,
      askedAt: workspaceCharters.askedAt,
      asked: count(workspaceMembers.userId),
      agreed: count(charterAgreements.userId),
      lastAgreedAt: max(charterAgreements.agreedAt),
    })
    .from(workspaceCharters)
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceCharters.workspaceId),
        inArray(workspaceMembers.role, CHARTER_ROLES),
        saidYes(sql`${workspaceMembers}.workspace_id`, sql`${workspaceMembers}.user_id`),
      ),
    )
    .leftJoin(
      charterAgreements,
      and(
        eq(charterAgreements.documentId, workspaceCharters.documentId),
        eq(charterAgreements.userId, workspaceMembers.userId),
        eq(charterAgreements.documentVersion, workspaceCharters.askedVersion),
      ),
    )
    .where(inArray(workspaceCharters.workspaceId, ids))
    .groupBy(workspaceCharters.workspaceId, workspaceCharters.askedAt);
  return new Map(rows.map(({ workspaceId, ...charter }) => [workspaceId, charter]));
}

/**
 * When someone who said yes last moved a card, on the boards the whole
 * team reads: a move on a private board is that board's own.
 */
async function lastMoves(db: Executor, ids: string[]): Promise<Latest> {
  const rows = await db
    .select({ workspaceId: auditEvents.workspaceId, at: max(auditEvents.createdAt) })
    .from(auditEvents)
    .innerJoin(
      issues,
      and(eq(issues.id, auditEvents.entityId), eq(issues.workspaceId, auditEvents.workspaceId)),
    )
    .innerJoin(projects, and(eq(projects.id, issues.projectId), eq(projects.private, false)))
    .where(
      and(
        inArray(auditEvents.workspaceId, ids),
        eq(auditEvents.eventType, 'issue.status_changed'),
        saidYes(sql`${auditEvents}.workspace_id`, sql`${auditEvents}.actor_id`),
      ),
    )
    .groupBy(auditEvents.workspaceId);
  return latest(rows);
}

/**
 * When someone who said yes last proposed or decided a decision, outside
 * private boards.
 */
async function lastDecisions(db: Executor, ids: string[]): Promise<Latest> {
  const team = sql`${decisions}.workspace_id`;
  const proposed = sql`case when ${saidYes(team, sql`${decisions}.proposed_by_id`)}
    then ${decisions}.created_at end`;
  const decided = sql`case when ${saidYes(team, sql`${decisions}.decided_by_id`)}
    then ${decisions}.decided_at end`;
  const rows = await db
    .select({
      workspaceId: decisions.workspaceId,
      at: max(sql`greatest(${proposed}, ${decided})`).mapWith(decisions.createdAt),
    })
    .from(decisions)
    .where(and(inArray(decisions.workspaceId, ids), decisionVisibleTo(ON_NO_BOARD)))
    .groupBy(decisions.workspaceId);
  return latest(rows);
}

function latest(rows: readonly { workspaceId: string; at: Date | null }[]): Latest {
  return new Map(rows.flatMap(({ workspaceId, at }) => (at ? [[workspaceId, at] as const] : [])));
}

/**
 * The health of each team given that is in course mode, by workspace id:
 * one query for course mode, one for who said yes, and one per signal,
 * for any number of teams.
 */
export async function teamHealth(
  db: Executor,
  workspaceIds: readonly string[],
  now = new Date(),
): Promise<Map<string, TeamHealth>> {
  if (workspaceIds.length === 0) return new Map();
  const ids = await inCourseMode(db, workspaceIds);
  if (ids.length === 0) return new Map();
  const [agreed, rounds, chosen, moves, decided] = await Promise.all([
    agreedCounts(db, ids),
    lastRounds(db, ids),
    charters(db, ids),
    lastMoves(db, ids),
    lastDecisions(db, ids),
  ]);
  return new Map(
    ids.map((id) => [
      id,
      teamHealthOf(
        {
          agreed: agreed.get(id) ?? 0,
          round: rounds.get(id) ?? null,
          charter: chosen.get(id) ?? null,
          lastMove: moves.get(id) ?? null,
          lastDecision: decided.get(id) ?? null,
        },
        now,
      ),
    ]),
  );
}

/** The health of a course's linked teams in course mode, for its instructors. */
export async function courseHealth(db: Executor, courseId: string) {
  const linked = await db
    .select({ workspaceId: courseTeams.workspaceId })
    .from(courseTeams)
    .where(and(eq(courseTeams.courseId, courseId), eq(courseTeams.state, 'linked')));
  const health = await teamHealth(
    db,
    linked.map((row) => row.workspaceId),
  );
  return { teams: [...health].map(([workspaceId, signals]) => ({ workspaceId, health: signals })) };
}
