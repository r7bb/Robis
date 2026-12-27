import {
  checkinRatings,
  checkinResponses,
  checkinRounds,
  type Database,
  holdLock,
  recordAudit,
  workspaces,
} from '@robis/database';
import {
  CHECKIN_ANSWERS_PER_MINUTE,
  canonicalZone,
  contracts,
  countsMoved,
  dayIn,
  isRoundOpen,
  isUuid,
  ratingsProblem,
  shiftDay,
} from '@robis/shared';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  myAnswer,
  openRound,
  resultFor,
  roundBefore,
  roundsOver,
  scheduleOf,
  settingsOf,
  settingsRowOf,
  teammatesOf,
} from '../checkins/store.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Team check ins (Milestone D): the schedule, for admins; the round open
 * now and your own answer to it, for members; and your own results, as
 * counts with notes, never who gave which. A guest is outside the team and
 * an agent never answers for anyone (`checkin:answer` is withheld from
 * agents), so both are refused at every route but none.
 */

/** Reads one person may make in a minute: the page and its refreshes. */
const READS_PER_MINUTE = 120;
/** Changes to the schedule one admin may make in a minute. */
const SETTINGS_PER_MINUTE = 10;
/** Days a round looks back when there is no round before it and no schedule. */
const DEFAULT_LOOK_BACK_WEEKS = 4;
const DAYS_IN_WEEK = 7;
/** Rounds the results compare: the last one over and the one before it. */
const RESULT_ROUNDS = 2;

/** A note as kept: none for an empty one. */
function noteOf(note: string | null): string | null {
  const trimmed = note?.trim();
  return trimmed ? trimmed : null;
}

export async function checkinRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const readLimit = rateLimit({ name: 'checkins', limit: READS_PER_MINUTE, windowMs: 60_000 });
  const answerLimit = rateLimit({
    name: 'checkin-answer',
    limit: CHECKIN_ANSWERS_PER_MINUTE,
    windowMs: 60_000,
  });
  const settingsLimit = rateLimit({
    name: 'checkin-settings',
    limit: SETTINGS_PER_MINUTE,
    windowMs: 60_000,
  });
  const member = [requireAuth, requireMembership(db, 'checkin:answer')];
  const admin = [requireAuth, requireMembership(db, 'checkin:configure')];

  async function settingsIn(workspaceId: string) {
    const row = await settingsRowOf(db, workspaceId);
    if (!row) throw ApiError.notFound('Workspace not found');
    return row;
  }

  serve(
    app,
    contracts['checkins.settings'],
    { preHandler: [...admin, readLimit] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      return { settings: settingsOf(await settingsIn(workspaceId), new Date()) };
    },
  );

  /**
   * On, off, or a new rhythm. The first round of a new schedule opens on
   * or after today on its clock; turning check ins off closes a round that
   * is open, and keeps every answer already given.
   */
  serve(
    app,
    contracts['checkins.setSettings'],
    { preHandler: [...admin, settingsLimit] },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const zone = canonicalZone(body.timeZone);
      if (!zone) throw ApiError.badRequest('That is not a time zone Robis knows', 'bad_time_zone');
      const now = new Date();
      const row = await db.transaction(async (tx) => {
        await holdLock(tx, `checkins:${workspaceId}`);
        const before = await settingsRowOf(tx, workspaceId);
        if (!before) throw ApiError.notFound('Workspace not found');
        const on = body.everyWeeks !== null;
        const same =
          before.everyWeeks === body.everyWeeks &&
          before.weekday === body.weekday &&
          before.timeZone === zone;
        const since = on ? (same && before.since ? before.since : dayIn(now, zone)) : null;
        await tx
          .update(workspaces)
          .set({
            checkinEveryWeeks: body.everyWeeks,
            checkinWeekday: body.weekday,
            checkinTimeZone: zone,
            checkinSince: since,
            updatedAt: now,
          })
          .where(eq(workspaces.id, workspaceId));
        if (!on) {
          await tx
            .update(checkinRounds)
            .set({ closedAt: now })
            .where(
              and(
                eq(checkinRounds.workspaceId, workspaceId),
                isNull(checkinRounds.closedAt),
                gt(checkinRounds.closesAt, now),
              ),
            );
        }
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.checkins_set',
          payload: {
            enabled: on,
            everyWeeks: body.everyWeeks,
            weekday: body.weekday,
            timeZone: zone,
          },
        });
        return { everyWeeks: body.everyWeeks, weekday: body.weekday, timeZone: zone, since };
      });
      return { settings: settingsOf(row, now) };
    },
  );

  serve(app, contracts['checkins.get'], { preHandler: [...member, readLimit] }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const userId = currentUser(request).id;
    const now = new Date();
    const row = await settingsIn(workspaceId);
    const schedule = scheduleOf(row);
    const round = await openRound(db, workspaceId, now);
    const settings = settingsOf(row, now);
    if (!round) {
      return {
        on: schedule !== null,
        round: null,
        answer: null,
        coversFrom: null,
        nextOpensOn: settings.nextOpensOn,
      };
    }
    const before = await roundBefore(db, workspaceId, round.opensAt);
    const weeks = row.everyWeeks ?? DEFAULT_LOOK_BACK_WEEKS;
    return {
      on: schedule !== null,
      round: {
        id: round.id,
        opensOn: round.opensOn,
        opensAt: round.opensAt,
        closesAt: round.closesAt,
      },
      answer: await myAnswer(db, workspaceId, round.id, userId),
      coversFrom: before?.opensOn ?? shiftDay(round.opensOn, -weeks * DAYS_IN_WEEK),
      nextOpensOn: settings.nextOpensOn,
    };
  });

  /**
   * Your answer, new or changed, while the round is open. Through the
   * idempotency ledger, so an answer queued offline and sent twice lands
   * once; and one person's answers to a round are written one at a time.
   */
  serve(
    app,
    contracts['checkins.answer'],
    { preHandler: [...member, answerLimit] },
    async (request, { params: { roundId }, body }, reply) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      if (!isUuid(roundId)) throw ApiError.notFound('Round not found');
      return withIdempotency(db, request, reply, 200, async () => {
        await db.transaction(async (tx) => {
          await holdLock(tx, `checkin-answer:${roundId}:${userId}`);
          const [round] = await tx
            .select({
              opensAt: checkinRounds.opensAt,
              closesAt: checkinRounds.closesAt,
              closedAt: checkinRounds.closedAt,
            })
            .from(checkinRounds)
            .where(and(eq(checkinRounds.id, roundId), eq(checkinRounds.workspaceId, workspaceId)));
          if (!round) throw ApiError.notFound('Round not found');
          if (!isRoundOpen(round, new Date())) {
            throw ApiError.conflict('This check in is closed', 'round_closed');
          }
          const problem = ratingsProblem(
            body.ratings,
            userId,
            await teammatesOf(tx, workspaceId, userId),
          );
          if (problem) {
            throw ApiError.badRequest('Rate each teammate in the team once', problem);
          }
          await tx
            .insert(checkinResponses)
            .values({ roundId, workspaceId, userId, did: body.did, blockedBy: body.blockedBy })
            .onConflictDoUpdate({
              target: [checkinResponses.roundId, checkinResponses.userId],
              set: { did: body.did, blockedBy: body.blockedBy, updatedAt: sql`now()` },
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
          if (body.ratings.length > 0) {
            await tx.insert(checkinRatings).values(
              body.ratings.map((rating) => ({
                roundId,
                workspaceId,
                raterId: userId,
                rateeId: rating.rateeId,
                answer: rating.answer,
                note: noteOf(rating.note),
              })),
            );
          }
          // That someone answered, never what they said or about whom.
          await recordAudit(tx, auditActor(request), {
            workspaceId,
            entityType: 'checkin_round',
            entityId: roundId,
            eventType: 'checkin.answered',
            payload: {},
          });
        });
        const answer = await myAnswer(db, workspaceId, roundId, userId);
        if (!answer) throw ApiError.notFound('Round not found');
        return { answer };
      });
    },
  );

  /**
   * Your own results: the last round that is over, and how your counts
   * moved since the one before. Only rounds that are over, so counts never
   * change under someone's eyes as each teammate answers, which could say
   * who gave which.
   */
  serve(
    app,
    contracts['checkins.results'],
    { preHandler: [...member, readLimit] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const [latest, previous] = await roundsOver(db, workspaceId, new Date(), RESULT_ROUNDS);
      if (!latest) return { round: null, result: null, previous: null, moved: null };
      const result = await resultFor(db, workspaceId, latest.id, userId);
      const before = previous ? await resultFor(db, workspaceId, previous.id, userId) : null;
      return {
        round: { id: latest.id, opensOn: latest.opensOn },
        result,
        previous: previous ? { opensOn: previous.opensOn } : null,
        moved: before ? countsMoved(result, before) : null,
      };
    },
  );

  /** The owner's clearing of every answer, as the proposal keeps them until then. */
  serve(
    app,
    contracts['checkins.clear'],
    { preHandler: [...admin, settingsLimit] },
    async (request) => {
      const { workspaceId, role } = currentMembership(request);
      if (role !== 'OWNER') throw ApiError.forbidden('Only an owner can clear check in answers');
      return db.transaction(async (tx) => {
        const ratings = await tx
          .delete(checkinRatings)
          .where(eq(checkinRatings.workspaceId, workspaceId))
          .returning({ roundId: checkinRatings.roundId });
        const answers = await tx
          .delete(checkinResponses)
          .where(eq(checkinResponses.workspaceId, workspaceId))
          .returning({ roundId: checkinResponses.roundId });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.checkins_cleared',
          payload: { answers: answers.length, ratings: ratings.length },
        });
        return { answers: answers.length, ratings: ratings.length };
      });
    },
  );
}
