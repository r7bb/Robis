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
import { and, count, desc, eq, inArray, isNotNull, isNull, lt, max, or, sql } from 'drizzle-orm';
import { TEAM_ROLES } from '../course/store.ts';
import { decisionVisibleTo } from '../decisions/store.ts';

/**
 * A team's health at a glance (`team-health.ts`), for a course's teams at
 * once: one query per signal, whatever the number of teams, and each
 * answer about the team as a whole. Nothing here reads a name, and nothing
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

/** Of these teams, the ones in course mode. */
async function inCourseMode(db: Executor, workspaceIds: readonly string[]) {
  const rows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(inArray(workspaces.id, [...workspaceIds]), eq(workspaces.courseMode, true)));
  return rows.map((row) => row.id);
}

/**
 * Each team's last round that is over, with how many in the team said yes
 * and how many of them answered it: counted as the observer counts, only
 * people who said yes to the words as they read now.
 */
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
  const agreed = db.$with('said_yes').as(
    db
      .select({ workspaceId: workspaceMembers.workspaceId, userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .innerJoin(
        courseConsents,
        and(
          eq(courseConsents.workspaceId, workspaceMembers.workspaceId),
          eq(courseConsents.userId, workspaceMembers.userId),
        ),
      )
      .where(
        and(
          inArray(workspaceMembers.workspaceId, ids),
          inArray(workspaceMembers.role, TEAM_ROLES),
          eq(users.kind, 'human'),
          isNull(users.deletedAt),
          eq(courseConsents.answer, 'yes'),
          eq(courseConsents.version, COURSE_CONSENT_VERSION),
        ),
      ),
  );
  const rows = await db
    .with(last, agreed)
    .select({
      workspaceId: last.workspaceId,
      closesAt: last.closesAt,
      agreed: sql<number>`count(${agreed.userId})::int`,
      answered: sql<number>`count(${checkinResponses.userId})::int`,
    })
    .from(last)
    .leftJoin(agreed, eq(agreed.workspaceId, last.workspaceId))
    .leftJoin(
      checkinResponses,
      and(eq(checkinResponses.roundId, last.roundId), eq(checkinResponses.userId, agreed.userId)),
    )
    .groupBy(last.workspaceId, last.closesAt);
  return new Map(rows.map(({ workspaceId, ...round }) => [workspaceId, round]));
}

/**
 * Each team's charter, with how many are asked to agree and how many have
 * agreed to its words as last asked. The words themselves are not read:
 * the version asked is the one the team was told about.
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
        sql`exists (select 1 from ${users} where ${users.id} = ${workspaceMembers.userId}
          and ${users.kind} = 'human')`,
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
 * When a card last moved on each team's boards, kept to the boards the
 * whole team reads: a move on a private board is that board's own.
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
      and(inArray(auditEvents.workspaceId, ids), eq(auditEvents.eventType, 'issue.status_changed')),
    )
    .groupBy(auditEvents.workspaceId);
  return latest(rows);
}

/** When each team last proposed or made a decision, outside private boards. */
async function lastDecisions(db: Executor, ids: string[]): Promise<Latest> {
  const rows = await db
    .select({
      workspaceId: decisions.workspaceId,
      at: max(sql`greatest(${decisions.createdAt}, ${decisions.decidedAt})`).mapWith(
        decisions.createdAt,
      ),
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
 * The health of each team given that is in course mode, by workspace id.
 * Four queries for the signals, and one for course mode, for any number of
 * teams.
 */
export async function teamHealth(
  db: Executor,
  workspaceIds: readonly string[],
  now = new Date(),
): Promise<Map<string, TeamHealth>> {
  if (workspaceIds.length === 0) return new Map();
  const ids = await inCourseMode(db, workspaceIds);
  if (ids.length === 0) return new Map();
  const [rounds, chosen, moves, decided] = await Promise.all([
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
