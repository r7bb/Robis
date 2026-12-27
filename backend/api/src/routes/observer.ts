import {
  checkinRatings,
  checkinResponses,
  checkinRounds,
  type Database,
  decisions,
  recordAudit,
  users,
} from '@robis/database';
import {
  CHECKIN_ANSWERS,
  type CheckinCounts,
  CONTRIBUTION_MIN_COUNT,
  CONTRIBUTION_PERIOD_DAYS_MAX,
  contracts,
  DECISIONS_LIST_MAX,
  decisionKey,
  isUuid,
  type ObserverView,
  observedCount,
  observedRound,
  observerPeriod,
  periodBounds,
} from '@robis/shared';
import { and, desc, eq, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import type { Asked } from '../contribution/items.ts';
import { contributionCategories } from '../contribution/record.ts';
import { courseRowOf, requireObserver, teamAnswers } from '../course/store.ts';
import { decisionVisibleTo } from '../decisions/store.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { inSnapshot, periodOf } from './contribution.ts';

/**
 * The observer's reads (D5): a guest an admin chose reads, for the members
 * who said yes, their contribution records as counts, the check ins as
 * counts for the team as a whole, and the decisions. Never a rating, never
 * who rated whom, never a note, never an event's title, and nothing of
 * anyone who has not said yes: they are a name and "not yet agreed".
 *
 * Every read is an `observer.viewed` event in the audit trail, written
 * before the answer goes out, so the team sees in its activity when and
 * what the observer looked at. Nothing here writes anything else.
 */

/** Reads one observer may make in a minute: a page and its refreshes, not a script. */
const READS_PER_MINUTE = 60;
/** Check in rounds the observer sees, newest first. */
const ROUNDS_SHOWN = 12;

type View = {
  view: ObserverView;
  /** The member whose record was read, for a record. */
  subject?: { id: string; username: string };
  /** The period read, for a record. */
  period?: { from: string; to: string };
};

/** Write the read to the audit trail, in the reader's name. */
async function recordView(db: Database, request: FastifyRequest, read: View) {
  const { workspaceId } = currentMembership(request);
  await db.transaction((tx) =>
    recordAudit(tx, auditActor(request), {
      workspaceId,
      entityType: read.subject ? 'member' : 'workspace',
      entityId: read.subject?.id ?? workspaceId,
      eventType: 'observer.viewed',
      payload: { view: read.view, ...(read.period ?? {}) },
      ...(read.subject
        ? { personal: { subjectId: read.subject.id, fields: { username: read.subject.username } } }
        : {}),
    }),
  );
}

const zero = (): CheckinCounts => ({ yes: 0, partly: 0, no: 0 });

export async function observerRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const limit = rateLimit({ name: 'observer', limit: READS_PER_MINUTE, windowMs: 60_000 });
  const observer = [
    requireAuth,
    requireMembership(db, 'workspace:read'),
    requireObserver(db),
    limit,
  ];

  serve(app, contracts['observer.overview'], { preHandler: observer }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const [row, team] = await Promise.all([
      courseRowOf(db, workspaceId),
      teamAnswers(db, workspaceId),
    ]);
    if (!row) throw ApiError.notFound('Workspace not found');
    await recordView(db, request, { view: 'overview' });
    return {
      workspace: row.name,
      agreed: team.filter((person) => person.agreed).map(({ userId, name }) => ({ userId, name })),
      notYet: team.filter((person) => !person.agreed).map(({ name }) => ({ name })),
    };
  });

  /**
   * One agreed member's record, as counts per category and nothing behind
   * them: the events name issues, documents and rooms a guest may not read.
   * The period is widened to whole weeks, and under ten reads the same as
   * none. Anyone who has not said yes is not found, as a stranger would be.
   */
  serve(
    app,
    contracts['observer.record'],
    { preHandler: observer },
    async (request, { params: { userId }, query }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(userId)) throw ApiError.notFound('Person not found');
      const team = await teamAnswers(db, workspaceId);
      const person = team.find((member) => member.userId === userId && member.agreed);
      if (!person) throw ApiError.notFound('Person not found');
      const [account] = await db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, userId));
      if (!account) throw ApiError.notFound('Person not found');
      // Whole weeks only, so two periods cannot be chosen a day apart.
      const requested = periodOf(query);
      const { from, to } = observerPeriod(
        requested.from,
        requested.to,
        CONTRIBUTION_PERIOD_DAYS_MAX,
      );
      const asked: Asked = {
        workspaceId,
        subjectId: userId,
        // Counted as the observer may see: someone's draft is never counted.
        viewerId: currentUser(request).id,
        from,
        to,
        // An observer's counts are on whole UTC weeks, the same for everyone.
        timeZone: 'UTC',
        ...periodBounds(from, to),
      };
      const categories = await inSnapshot(db, (tx) => contributionCategories(tx, asked));
      await recordView(db, request, {
        view: 'record',
        subject: { id: userId, username: account.username },
        period: { from, to },
      });
      return {
        user: { id: userId, name: person.name },
        from,
        to,
        minCount: CONTRIBUTION_MIN_COUNT as typeof CONTRIBUTION_MIN_COUNT,
        categories: categories.map(({ category, count, items }) => ({
          category,
          ...observedCount(count ?? items.length),
        })),
      };
    },
  );

  /**
   * Rounds that are over, as counts for the team: only people who said yes
   * count, as raters and as rated, and the ratings are added up for the
   * whole team, shown only above the floors in `observedRound`. Rater ids
   * are read to count them and never leave here.
   */
  serve(app, contracts['observer.checkins'], { preHandler: observer }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const now = new Date();
    const team = await teamAnswers(db, workspaceId);
    const agreed = team.filter((person) => person.agreed).map((person) => person.userId);
    const rounds = await db
      .select({
        id: checkinRounds.id,
        opensOn: checkinRounds.opensOn,
        closesAt: checkinRounds.closesAt,
      })
      .from(checkinRounds)
      .where(
        and(
          eq(checkinRounds.workspaceId, workspaceId),
          or(isNotNull(checkinRounds.closedAt), lt(checkinRounds.closesAt, now)),
        ),
      )
      .orderBy(desc(checkinRounds.opensAt))
      .limit(ROUNDS_SHOWN);
    const counted = await countRounds(
      db,
      workspaceId,
      rounds.map((round) => round.id),
      agreed,
    );
    await recordView(db, request, { view: 'checkins' });
    return {
      rounds: rounds.map((round) => {
        const tally = counted.get(round.id);
        return {
          opensOn: round.opensOn,
          closesAt: round.closesAt,
          ...observedRound({
            agreed: agreed.length,
            answered: tally?.answered ?? 0,
            raters: tally?.raters ?? 0,
            counts: tally?.counts ?? zero(),
          }),
        };
      }),
    };
  });

  /** The decisions, without who proposed, owns or decided each. */
  serve(app, contracts['observer.decisions'], { preHandler: observer }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const rows = await db
      .select({
        id: decisions.id,
        number: decisions.number,
        title: decisions.title,
        statement: decisions.statement,
        status: decisions.status,
        confidence: decisions.confidence,
        decidedAt: decisions.decidedAt,
        createdAt: decisions.createdAt,
      })
      .from(decisions)
      // A decision kept on a private board the observer is not on is not theirs to read.
      .where(
        and(eq(decisions.workspaceId, workspaceId), decisionVisibleTo(currentUser(request).id)),
      )
      .orderBy(desc(decisions.number))
      .limit(DECISIONS_LIST_MAX);
    await recordView(db, request, { view: 'decisions' });
    return {
      decisions: rows.map(({ number, ...row }) => ({ ...row, key: decisionKey(number) })),
    };
  });
}

type RoundTally = { answered: number; raters: number; counts: CheckinCounts };

/**
 * For each round, among the people who said yes: how many answered, how
 * many rated someone, and every rating between two of them by answer.
 */
async function countRounds(
  db: Database,
  workspaceId: string,
  roundIds: readonly string[],
  agreed: readonly string[],
): Promise<Map<string, RoundTally>> {
  const tallies = new Map<string, RoundTally>();
  if (roundIds.length === 0 || agreed.length === 0) return tallies;
  const tallyOf = (roundId: string) => {
    const known = tallies.get(roundId);
    if (known) return known;
    const fresh = { answered: 0, raters: 0, counts: zero() };
    tallies.set(roundId, fresh);
    return fresh;
  };
  const between = and(
    eq(checkinRatings.workspaceId, workspaceId),
    inArray(checkinRatings.roundId, [...roundIds]),
    inArray(checkinRatings.raterId, [...agreed]),
    inArray(checkinRatings.rateeId, [...agreed]),
  );
  const [answers, raters, ratings] = await Promise.all([
    db
      .select({ roundId: checkinResponses.roundId, count: sql<number>`count(*)::int` })
      .from(checkinResponses)
      .where(
        and(
          eq(checkinResponses.workspaceId, workspaceId),
          inArray(checkinResponses.roundId, [...roundIds]),
          inArray(checkinResponses.userId, [...agreed]),
        ),
      )
      .groupBy(checkinResponses.roundId),
    db
      .select({
        roundId: checkinRatings.roundId,
        count: sql<number>`count(distinct ${checkinRatings.raterId})::int`,
      })
      .from(checkinRatings)
      .where(between)
      .groupBy(checkinRatings.roundId),
    db
      .select({
        roundId: checkinRatings.roundId,
        answer: checkinRatings.answer,
        count: sql<number>`count(*)::int`,
      })
      .from(checkinRatings)
      .where(between)
      .groupBy(checkinRatings.roundId, checkinRatings.answer),
  ]);
  for (const row of answers) tallyOf(row.roundId).answered = row.count;
  for (const row of raters) tallyOf(row.roundId).raters = row.count;
  for (const row of ratings) {
    const answer = CHECKIN_ANSWERS.find((known) => known === row.answer);
    if (answer) tallyOf(row.roundId).counts[answer] = row.count;
  }
  return tallies;
}
