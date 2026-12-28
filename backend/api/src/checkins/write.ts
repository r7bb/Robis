import {
  type AuditActor,
  checkinRatings,
  checkinResponses,
  recordAudit,
  type Tx,
} from '@robis/database';
import { type CheckinAnswer, ratingsProblem } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { teammatesOf } from './store.ts';

/**
 * One member's answer to a check in round, as the answer route writes it:
 * shared with the demo data, which answers a round already over. The
 * caller checks the round is one that takes this answer.
 */

/** A note as kept: none for an empty one. */
function noteOf(note: string | null | undefined): string | null {
  const trimmed = note?.trim();
  return trimmed ? trimmed : null;
}

export type CheckinAnswerInput = {
  did: string;
  blockedBy: string;
  ratings: readonly { rateeId: string; answer: CheckinAnswer; note?: string | null }[];
  /**
   * Their answer about themselves, kept on the answer and never as a
   * rating: a value sets it, null clears it, and left out (an older client,
   * or an answer queued before there was one) what is stored is kept.
   */
  selfAnswer?: CheckinAnswer | null;
};

/**
 * Store this person's answer, new or changed: what they did and what got
 * in their way, their answer about themselves, and their ratings of each
 * teammate, replacing any given before. Ratings name only teammates, once each and never themselves.
 * The audit trail says that someone answered, never what or about whom.
 */
export async function storeCheckinAnswer(
  tx: Tx,
  actor: AuditActor & { id: string },
  where: { workspaceId: string; roundId: string },
  input: CheckinAnswerInput,
) {
  const { workspaceId, roundId } = where;
  const userId = actor.id;
  // Left out: a new answer has none, and a changed one keeps what it had.
  const selfAnswer = input.selfAnswer ?? null;
  const selfChange = input.selfAnswer === undefined ? {} : { selfAnswer };
  const problem = ratingsProblem(input.ratings, userId, await teammatesOf(tx, workspaceId, userId));
  if (problem) throw ApiError.badRequest('Rate each teammate in the team once', problem);
  await tx
    .insert(checkinResponses)
    .values({
      roundId,
      workspaceId,
      userId,
      did: input.did,
      blockedBy: input.blockedBy,
      selfAnswer,
    })
    .onConflictDoUpdate({
      target: [checkinResponses.roundId, checkinResponses.userId],
      set: { did: input.did, blockedBy: input.blockedBy, ...selfChange, updatedAt: sql`now()` },
    });
  await tx
    .delete(checkinRatings)
    .where(
      and(
        eq(checkinRatings.workspaceId, workspaceId),
        eq(checkinRatings.roundId, roundId),
        eq(checkinRatings.raterId, userId),
      ),
    );
  if (input.ratings.length > 0) {
    await tx.insert(checkinRatings).values(
      input.ratings.map((rating) => ({
        roundId,
        workspaceId,
        raterId: userId,
        rateeId: rating.rateeId,
        answer: rating.answer,
        note: noteOf(rating.note),
      })),
    );
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'checkin_round',
    entityId: roundId,
    eventType: 'checkin.answered',
    payload: {},
  });
}
