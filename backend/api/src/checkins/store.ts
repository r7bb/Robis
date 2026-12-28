import {
  checkinRatings,
  checkinResponses,
  checkinRounds,
  type Executor,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  type CheckinAnswer,
  type CheckinResult,
  type CheckinSchedule,
  nextOpeningDay,
  resultOf,
} from '@robis/shared';
import { and, desc, eq, gt, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';

/**
 * Reads for team check ins, shared by the routes and the account copy.
 * The ratings about a person are only ever read here as answers and
 * notes, never with who gave them: no select below names a rater.
 */

/** A workspace's check in settings, as stored. */
export type CheckinSettingsRow = {
  everyWeeks: number | null;
  weekday: number;
  timeZone: string;
  since: string | null;
};

export async function settingsRowOf(
  db: Executor,
  workspaceId: string,
): Promise<CheckinSettingsRow | null> {
  const [row] = await db
    .select({
      everyWeeks: workspaces.checkinEveryWeeks,
      weekday: workspaces.checkinWeekday,
      timeZone: workspaces.checkinTimeZone,
      since: workspaces.checkinSince,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row ?? null;
}

/** The schedule, while check ins are on. */
export function scheduleOf(row: CheckinSettingsRow): CheckinSchedule | null {
  if (row.everyWeeks === null || row.since === null) return null;
  return {
    everyWeeks: row.everyWeeks,
    weekday: row.weekday,
    timeZone: row.timeZone,
    since: row.since,
  };
}

/** The settings as the routes answer them. */
export function settingsOf(row: CheckinSettingsRow, now: Date) {
  const schedule = scheduleOf(row);
  return {
    everyWeeks: row.everyWeeks,
    weekday: row.weekday,
    timeZone: row.timeZone,
    nextOpensOn: schedule ? nextOpeningDay(schedule, now) : null,
  };
}

const roundColumns = {
  id: checkinRounds.id,
  opensOn: checkinRounds.opensOn,
  opensAt: checkinRounds.opensAt,
  closesAt: checkinRounds.closesAt,
  closedAt: checkinRounds.closedAt,
};

/** The round taking answers at `now`, if one is. */
export async function openRound(db: Executor, workspaceId: string, now: Date) {
  const [round] = await db
    .select(roundColumns)
    .from(checkinRounds)
    .where(
      and(
        eq(checkinRounds.workspaceId, workspaceId),
        isNull(checkinRounds.closedAt),
        lte(checkinRounds.opensAt, now),
        gt(checkinRounds.closesAt, now),
      ),
    )
    .orderBy(desc(checkinRounds.opensAt))
    .limit(1);
  return round ?? null;
}

/** The round that opened before this one, if any. */
export async function roundBefore(db: Executor, workspaceId: string, opensAt: Date) {
  const [round] = await db
    .select(roundColumns)
    .from(checkinRounds)
    .where(and(eq(checkinRounds.workspaceId, workspaceId), lt(checkinRounds.opensAt, opensAt)))
    .orderBy(desc(checkinRounds.opensAt))
    .limit(1);
  return round ?? null;
}

/** The latest rounds that are over, newest first. */
export async function roundsOver(db: Executor, workspaceId: string, now: Date, limit: number) {
  return db
    .select(roundColumns)
    .from(checkinRounds)
    .where(
      and(
        eq(checkinRounds.workspaceId, workspaceId),
        or(sql`${checkinRounds.closedAt} is not null`, lte(checkinRounds.closesAt, now)),
      ),
    )
    .orderBy(desc(checkinRounds.opensAt))
    .limit(limit);
}

/** One person's own answer to a round, with the ratings they gave; null if none yet. */
export async function myAnswer(db: Executor, workspaceId: string, roundId: string, userId: string) {
  const [response] = await db
    .select({
      did: checkinResponses.did,
      blockedBy: checkinResponses.blockedBy,
      selfAnswer: checkinResponses.selfAnswer,
      submittedAt: checkinResponses.submittedAt,
      updatedAt: checkinResponses.updatedAt,
    })
    .from(checkinResponses)
    .where(
      and(
        eq(checkinResponses.workspaceId, workspaceId),
        eq(checkinResponses.roundId, roundId),
        eq(checkinResponses.userId, userId),
      ),
    );
  if (!response) return null;
  const { selfAnswer, ...rest } = response;
  const given = await db
    .select({
      rateeId: checkinRatings.rateeId,
      answer: checkinRatings.answer,
      note: checkinRatings.note,
    })
    .from(checkinRatings)
    .where(
      and(
        eq(checkinRatings.workspaceId, workspaceId),
        eq(checkinRatings.roundId, roundId),
        eq(checkinRatings.raterId, userId),
      ),
    )
    .orderBy(checkinRatings.rateeId);
  return {
    ...rest,
    selfAnswer: selfAnswer as CheckinAnswer | null,
    ratings: given.map((row) => ({ ...row, answer: row.answer as CheckinAnswer })),
  };
}

/**
 * What one person sees of the ratings about them in one round. Only the
 * answer and the note are read: never the rater.
 */
export async function resultFor(
  db: Executor,
  workspaceId: string,
  roundId: string,
  rateeId: string,
): Promise<CheckinResult> {
  const about = await db
    .select({ answer: checkinRatings.answer, note: checkinRatings.note })
    .from(checkinRatings)
    .where(
      and(
        eq(checkinRatings.workspaceId, workspaceId),
        eq(checkinRatings.roundId, roundId),
        eq(checkinRatings.rateeId, rateeId),
      ),
    );
  return resultOf(about.map((row) => ({ answer: row.answer as CheckinAnswer, note: row.note })));
}

/** One person's own answer about themselves in one round, or null when they gave none. */
export async function selfAnswerIn(
  db: Executor,
  workspaceId: string,
  roundId: string,
  userId: string,
): Promise<CheckinAnswer | null> {
  const [row] = await db
    .select({ selfAnswer: checkinResponses.selfAnswer })
    .from(checkinResponses)
    .where(
      and(
        eq(checkinResponses.workspaceId, workspaceId),
        eq(checkinResponses.roundId, roundId),
        eq(checkinResponses.userId, userId),
      ),
    );
  return (row?.selfAnswer as CheckinAnswer | null | undefined) ?? null;
}

/** Whether a person has done the rater practice in a workspace. */
export async function hasPractised(
  db: Executor,
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ at: workspaceMembers.checkinPractisedAt })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  return row?.at != null;
}

/**
 * Who a member may rate: the people in the team (members, admins and
 * owners, never guests or agents) other than themselves.
 */
export async function teammatesOf(
  db: Executor,
  workspaceId: string,
  userId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ id: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        ne(workspaceMembers.role, 'GUEST'),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
        ne(workspaceMembers.userId, userId),
      ),
    );
  return new Set(rows.map((row) => row.id));
}
