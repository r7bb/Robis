import {
  checkinRatings,
  checkinResponses,
  checkinRounds,
  type Executor,
  users,
  workspaces,
} from '@robis/database';
import { type CheckinAnswer, isRoundOver, resultOf } from '@robis/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';

/** More rounds than any account answers; a bound all the same. */
const ROUNDS_MAX = 1_000;

/**
 * The answers you gave to team check ins, with your answer about yourself
 * and the ratings you gave in each. Your answer about yourself is yours:
 * it is here, and never among what teammates said about you below.
 */
async function answersOf(db: Executor, userId: string) {
  const answers = await db
    .select({
      roundId: checkinResponses.roundId,
      workspace: workspaces.name,
      opensOn: checkinRounds.opensOn,
      did: checkinResponses.did,
      blockedBy: checkinResponses.blockedBy,
      selfAnswer: checkinResponses.selfAnswer,
      submittedAt: checkinResponses.submittedAt,
      updatedAt: checkinResponses.updatedAt,
    })
    .from(checkinResponses)
    .innerJoin(checkinRounds, eq(checkinRounds.id, checkinResponses.roundId))
    .innerJoin(workspaces, eq(workspaces.id, checkinResponses.workspaceId))
    .where(eq(checkinResponses.userId, userId))
    .orderBy(asc(checkinRounds.opensAt))
    .limit(ROUNDS_MAX);
  const rounds = answers.map((answer) => answer.roundId);
  const given =
    rounds.length === 0
      ? []
      : await db
          .select({
            roundId: checkinRatings.roundId,
            teammate: users.name,
            answer: checkinRatings.answer,
            note: checkinRatings.note,
          })
          .from(checkinRatings)
          .innerJoin(users, eq(users.id, checkinRatings.rateeId))
          .where(and(eq(checkinRatings.raterId, userId), inArray(checkinRatings.roundId, rounds)))
          .orderBy(asc(users.name));
  return answers.map(({ roundId, selfAnswer, ...answer }) => ({
    ...answer,
    selfAnswer: selfAnswer as CheckinAnswer | null,
    ratingsGiven: given
      .filter((rating) => rating.roundId === roundId)
      .map(({ roundId: _round, ...rating }) => ({
        ...rating,
        answer: rating.answer as CheckinAnswer,
      })),
  }));
}

/**
 * What teammates said about you, round by round, as you see it in the
 * app: counts and notes from three ratings, never who gave which, and only
 * for rounds that are over.
 */
async function resultsOf(db: Executor, userId: string, now: Date) {
  const about = await db
    .select({
      roundId: checkinRatings.roundId,
      workspace: workspaces.name,
      opensOn: checkinRounds.opensOn,
      closesAt: checkinRounds.closesAt,
      closedAt: checkinRounds.closedAt,
      answer: checkinRatings.answer,
      note: checkinRatings.note,
    })
    .from(checkinRatings)
    .innerJoin(checkinRounds, eq(checkinRounds.id, checkinRatings.roundId))
    .innerJoin(workspaces, eq(workspaces.id, checkinRatings.workspaceId))
    .where(eq(checkinRatings.rateeId, userId))
    .orderBy(asc(checkinRounds.opensAt));
  const rounds = new Map<string, typeof about>();
  for (const row of about) {
    if (!isRoundOver(row, now)) continue;
    rounds.set(row.roundId, [...(rounds.get(row.roundId) ?? []), row]);
  }
  return [...rounds.values()].slice(0, ROUNDS_MAX).map((rows) => ({
    workspace: rows[0]!.workspace,
    opensOn: rows[0]!.opensOn,
    result: resultOf(rows.map((row) => ({ answer: row.answer as CheckinAnswer, note: row.note }))),
  }));
}

/** Your check in answers and your own results, for the account copy. */
export async function checkinsOf(db: Executor, userId: string, now: Date) {
  const [answers, results] = await Promise.all([answersOf(db, userId), resultsOf(db, userId, now)]);
  return { checkinAnswers: answers, checkinResults: results };
}
