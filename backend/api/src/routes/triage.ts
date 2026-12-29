import {
  type Database,
  enqueue,
  ideas,
  ideaVotes,
  issues,
  issueVisibleTo,
  NOTIFY_TRIAGE_OUTCOME_JOB,
  projectRowVisibleTo,
  projects,
  publishEvent,
  recordAudit,
  type TriageOutcome,
  type TriageOutcomeJob,
  type Tx,
  triageWatcher,
  users,
} from '@robis/database';
import {
  contracts,
  isUuid,
  positionBetween,
  TRIAGE_MATCHES_MAX,
  TRIAGE_SHOWN_MAX,
  TRIAGE_SNOOZE_DAYS_MAX,
} from '@robis/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { FILED_VALUES, valuesNow } from '../issues/audit-values.ts';
import { queueBoardArrival } from '../issues/board-arrival.ts';
import { closeFinishedParents } from '../issues/close-parent.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import type { SuggestionClient } from '../suggestions.ts';
import { assertCycleOn } from './cycles.ts';
import { assertAssignable, queueAssignment, queueUnblocked } from './issue-writes.ts';
import { loadProject } from './projects.ts';
import { decidesTriage } from './triage-rules.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Looks for an original a person may make in a minute while typing. */
const SIMILAR_PER_MINUTE = 60;

/**
 * The issue a decision is about, with its project's key; not found outside
 * the workspace or on a private board the viewer is not on.
 */
async function issueWithKey(db: Database, workspaceId: string, issueId: string, viewerId: string) {
  if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
  const [row] = await db
    .select({
      id: issues.id,
      projectId: issues.projectId,
      number: issues.number,
      title: issues.title,
      triageEnteredAt: issues.triageEnteredAt,
      projectKey: projects.key,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .limit(1);
  if (!row) throw ApiError.notFound('Issue not found');
  return { ...row, key: `${row.projectKey}-${row.number}` };
}

const NOT_IN_TRIAGE = () =>
  ApiError.conflict('That issue is no longer waiting in triage', 'not_in_triage');

/**
 * Hold the issue while it is still undecided. Two people deciding at once:
 * the second waits, then finds it decided and is told so.
 */
async function holdUndecided(tx: Tx, workspaceId: string, issueId: string) {
  const [held] = await tx
    .select({ id: issues.id })
    .from(issues)
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        isNotNull(issues.triageEnteredAt),
      ),
    )
    .for('update');
  if (!held) throw NOT_IN_TRIAGE();
}

/** What a decision answers with. */
const DECIDED = {
  id: issues.id,
  status: issues.status,
  priority: issues.priority,
  assigneeId: issues.assigneeId,
  cycleId: issues.cycleId,
  duplicateOfId: issues.duplicateOfId,
};

/** Which decisions whoever filed the issue is told of, by the event each records. */
const OUTCOMES: Readonly<Record<string, TriageOutcome>> = {
  'issue.triage_accepted': 'accepted',
  'issue.triage_declined': 'declined',
  'issue.triage_duplicate': 'duplicate',
};

/** Out of the inbox: no longer waiting, and no snooze left to come back from. */
const LEAVES_TRIAGE = { triageEnteredAt: null, triageSnoozedUntil: null } as const;

/** Snoozed now: hidden until a moment still ahead. */
const snoozedNow = (now: Date) =>
  and(isNotNull(issues.triageSnoozedUntil), gt(issues.triageSnoozedUntil, now)) as SQL;

/**
 * The ideas from a board's feedback page behind these issues, by issue:
 * the votes each has and whether the page shows it. Within the workspace.
 */
async function ideasFiled(db: Database, workspaceId: string, issueIds: readonly string[]) {
  const found = new Map<string, { votes: number; state: (typeof ideas.$inferSelect)['state'] }>();
  if (issueIds.length === 0) return found;
  const rows = await db
    .select({
      issueId: ideas.issueId,
      state: ideas.state,
      votes:
        sql<number>`(select count(*) from ${ideaVotes} where ${ideaVotes}.idea_id = ${ideas}.id)`.mapWith(
          Number,
        ),
    })
    .from(ideas)
    .where(and(eq(ideas.workspaceId, workspaceId), inArray(ideas.issueId, [...issueIds])));
  for (const row of rows) {
    if (row.issueId && !found.has(row.issueId)) {
      found.set(row.issueId, { votes: row.votes, state: row.state });
    }
  }
  return found;
}

/** The triage inbox (see `triage-rules.ts` for what goes there) and its decisions. */
export async function triageRoutes(
  app: FastifyInstance,
  opts: { db: Database; suggestions: SuggestionClient },
) {
  const { db, suggestions } = opts;
  // Each call is a title search or a call to the model: a person typing needs few.
  const similarLimit = rateLimit({
    name: 'triage-similar',
    limit: SIMILAR_PER_MINUTE,
    windowMs: 60_000,
  });

  /** The person deciding: a member who may change the board, never an agent. */
  function decider(request: FastifyRequest) {
    const user = currentUser(request);
    if (!decidesTriage(user)) {
      throw ApiError.forbidden('A person decides what happens to work in triage');
    }
    return user;
  }

  /**
   * One decision: checked, held, applied and recorded together, then told to
   * every open board. `apply` writes the issue and returns the event to record.
   */
  async function decide(
    request: FastifyRequest,
    issueId: string,
    apply: (
      tx: Tx,
      issue: Awaited<ReturnType<typeof issueWithKey>>,
    ) => Promise<{
      eventType: string;
      payload?: Record<string, unknown>;
      /** Fields whose new values the event records (R1, `audit-values.ts`). */
      valued?: readonly string[];
    }>,
  ) {
    const user = decider(request);
    const { workspaceId } = currentMembership(request);
    const issue = await issueWithKey(db, workspaceId, issueId, user.id);
    if (!issue.triageEnteredAt) throw NOT_IN_TRIAGE();

    const row = await db.transaction(async (tx) => {
      await holdUndecided(tx, workspaceId, issue.id);
      const event = await apply(tx, issue);
      const outcome = OUTCOMES[event.eventType];
      if (outcome) {
        const job: TriageOutcomeJob = { issueId: issue.id, outcome, actorId: user.id };
        await enqueue(tx, NOTIFY_TRIAGE_OUTCOME_JOB, job);
      }
      const [after] = await tx.select(DECIDED).from(issues).where(eq(issues.id, issue.id));
      const recorded = event.valued
        ? await valuesNow(tx, workspaceId, issue.id, event.valued)
        : null;
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'issue',
        entityId: issue.id,
        eventType: event.eventType,
        payload: { key: issue.key, title: issue.title, ...event.payload, ...recorded?.payload },
        ...recorded?.beside,
      });
      return after!;
    });

    await publishEvent(db, {
      type: 'issue.updated',
      workspaceId,
      projectId: issue.projectId,
      issueId: issue.id,
      actorId: user.id,
    });
    return { issue: { ...row, key: issue.key } };
  }

  serve(
    app,
    contracts['triage.list'],
    // Members and their agents: a guest suggests into the inbox, and does not read it.
    { preHandler: [requireAuth, requireMembership(db, 'issue:create')] },
    async (request, { params: { projectId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const now = new Date();
      const waiting = and(
        eq(issues.projectId, project.id),
        eq(issues.workspaceId, workspaceId),
        isNotNull(issues.triageEnteredAt),
      );
      const showing =
        query.snoozed === 'yes'
          ? snoozedNow(now)
          : or(isNull(issues.triageSnoozedUntil), lte(issues.triageSnoozedUntil, now));

      const rows = await db
        .select({
          id: issues.id,
          number: issues.number,
          title: issues.title,
          description: issues.description,
          priority: issues.priority,
          dueOn: issues.dueOn,
          createdAt: issues.createdAt,
          triageEnteredAt: issues.triageEnteredAt,
          snoozedUntil: issues.triageSnoozedUntil,
          requestFormId: issues.requestFormId,
          creatorId: users.id,
          creatorName: users.name,
          creatorKind: users.kind,
        })
        .from(issues)
        .innerJoin(users, eq(users.id, issues.createdBy))
        .where(and(waiting, showing))
        .orderBy(asc(issues.triageEnteredAt), asc(issues.number))
        .limit(TRIAGE_SHOWN_MAX);

      const [snoozed] = await db
        .select({ n: count() })
        .from(issues)
        .where(and(waiting, snoozedNow(now)));

      const watcher = await triageWatcher(db, workspaceId, project, now.toISOString().slice(0, 10));
      const ideaOf = await ideasFiled(
        db,
        workspaceId,
        rows.map((row) => row.id),
      );
      return {
        watcher,
        items: rows.map(
          ({ number, requestFormId, creatorId, creatorName, creatorKind, ...row }) => ({
            ...row,
            key: `${project.key}-${number}`,
            triageEnteredAt: row.triageEnteredAt!,
            createdBy: { id: creatorId, name: creatorName, kind: creatorKind },
            fromRequestForm: requestFormId !== null,
            idea: ideaOf.get(row.id) ?? null,
          }),
        ),
        snoozed: snoozed?.n ?? 0,
      };
    },
  );

  serve(
    app,
    contracts['triage.accept'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { issueId }, body }, reply) => {
      decider(request);
      const { workspaceId } = currentMembership(request);
      if (body.assigneeId) await assertAssignable(db, workspaceId, body.assigneeId);
      return withIdempotency(db, request, reply, 200, () =>
        decide(request, issueId, async (tx, issue) => {
          if (body.cycleId) await assertCycleOn(tx, workspaceId, issue.projectId, body.cycleId);
          // Onto the board at the top, as a new card goes: before the board's first.
          const [first] = await tx
            .select({ position: issues.position })
            .from(issues)
            .where(and(eq(issues.projectId, issue.projectId), isNull(issues.triageEnteredAt)))
            .orderBy(asc(issues.position))
            .limit(1);
          await tx
            .update(issues)
            .set({
              ...LEAVES_TRIAGE,
              position: positionBetween(null, first?.position ?? null),
              ...(body.priority ? { priority: body.priority } : {}),
              assigneeId: body.assigneeId ?? null,
              cycleId: body.cycleId ?? null,
              updatedAt: new Date(),
            })
            .where(eq(issues.id, issue.id));
          await queueAssignment(tx, auditActor(request), issue.id, body.assigneeId);
          await queueBoardArrival(tx, {
            issueId: issue.id,
            projectId: issue.projectId,
            actorId: currentUser(request).id,
          });
          return {
            eventType: 'issue.triage_accepted',
            payload: { fields: Object.keys(body) },
            // Onto the board: everything it lands with, for Rewind.
            valued: FILED_VALUES,
          };
        }),
      );
    },
  );

  serve(
    app,
    contracts['triage.decline'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { issueId }, body }, reply) =>
      withIdempotency(db, request, reply, 200, () =>
        decide(request, issueId, async (tx, issue) => {
          await tx
            .update(issues)
            .set({
              ...LEAVES_TRIAGE,
              status: 'CANCELED',
              triageDeclinedReason: body.reason,
              updatedAt: new Date(),
            })
            .where(eq(issues.id, issue.id));
          // Closed now, so whatever waited on it may be free to start, and
          // its parent may close, as for any other issue moved to Cancelled.
          await queueUnblocked(tx, auditActor(request), issue.id);
          await closeFinishedParents(tx, auditActor(request), {
            workspaceId: currentMembership(request).workspaceId,
            issueId: issue.id,
          });
          // That it was declined, not the reason's words: those are told to the
          // person who filed it, and kept on the issue, not copied to the trail.
          return { eventType: 'issue.triage_declined', valued: ['status'] };
        }),
      ),
  );

  serve(
    app,
    contracts['triage.duplicate'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { issueId }, body }, reply) => {
      decider(request);
      const { workspaceId } = currentMembership(request);
      const original = await issueWithKey(
        db,
        workspaceId,
        body.duplicateOfId,
        currentUser(request).id,
      ).catch((error: unknown) => {
        // Not found is the caller's mistake; anything else is ours, and says so.
        if (error instanceof ApiError && error.statusCode === 404) {
          throw ApiError.badRequest('That issue is not one of this workspace’s', 'bad_duplicate');
        }
        throw error;
      });
      if (original.id === issueId.toLowerCase()) {
        throw ApiError.badRequest('An issue is not a copy of itself', 'bad_duplicate');
      }
      if (original.triageEnteredAt) {
        throw ApiError.badRequest(
          'That issue is still waiting in triage too: decide it first',
          'duplicate_in_triage',
        );
      }
      return withIdempotency(db, request, reply, 200, () =>
        decide(request, issueId, async (tx, issue) => {
          // Held, so it cannot be removed between the check above and the save.
          const [still] = await tx
            .select({ id: issues.id })
            .from(issues)
            .where(and(eq(issues.id, original.id), eq(issues.workspaceId, workspaceId)))
            .for('share');
          if (!still) {
            throw ApiError.badRequest('That issue is not one of this workspace’s', 'bad_duplicate');
          }
          await tx
            .update(issues)
            .set({
              ...LEAVES_TRIAGE,
              status: 'CANCELED',
              duplicateOfId: original.id,
              updatedAt: new Date(),
            })
            .where(and(eq(issues.id, issue.id), eq(issues.workspaceId, workspaceId)));
          await queueUnblocked(tx, auditActor(request), issue.id);
          await closeFinishedParents(tx, auditActor(request), { workspaceId, issueId: issue.id });
          return {
            eventType: 'issue.triage_duplicate',
            payload: { of: original.key },
            valued: ['status'],
          };
        }),
      );
    },
  );

  /** Decided issues of the workspace a copy may point at: never itself, never one still waiting. */
  const MATCHABLE = (workspaceId: string, issueId: string, viewerId: string) =>
    and(
      eq(issues.workspaceId, workspaceId),
      isNull(issues.triageEnteredAt),
      sql`${issues.id} <> ${issueId}::uuid`,
      // Never one on a private board the person deciding is not on.
      projectRowVisibleTo(viewerId),
    ) as SQL;

  const MATCH = {
    id: issues.id,
    number: issues.number,
    title: issues.title,
    status: issues.status,
    projectKey: projects.key,
  };

  /** Issues whose key or title holds the words typed into the picker. */
  async function matchingWords(workspaceId: string, issueId: string, q: string, viewerId: string) {
    const byKey = /^([A-Za-z][A-Za-z0-9]*)-(\d{1,9})$/.exec(q);
    const words = byKey
      ? and(eq(projects.key, byKey[1]!.toUpperCase()), eq(issues.number, Number(byKey[2])))
      : sql`${issues.title} ilike ${`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`;
    return db
      .select(MATCH)
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(and(MATCHABLE(workspaceId, issueId, viewerId), words))
      .orderBy(desc(issues.updatedAt))
      .limit(TRIAGE_MATCHES_MAX);
  }

  /** The duplicate model's matches for the issue's own words, kept to decided ones. */
  async function matchingModel(request: FastifyRequest, workspaceId: string, issueId: string) {
    const [issue] = await db
      .select({ title: issues.title, description: issues.description })
      .from(issues)
      .where(
        and(
          eq(issues.id, issueId),
          eq(issues.workspaceId, workspaceId),
          issueVisibleTo(currentUser(request).id, issues.id),
        ),
      );
    if (!issue) throw ApiError.notFound('Issue not found');
    // A hint, never a failure: with the model away, the picker still searches by words.
    const similar = await suggestions
      .suggest(workspaceId, issue.title, issue.description ?? undefined, { requestId: request.id })
      .then((answer) => answer.similar)
      .catch((error: unknown) => {
        request.log.warn({ err: error }, 'triage similar lookup failed');
        return [];
      });
    const scores = new Map(similar.map((match) => [match.id, match.score]));
    if (scores.size === 0) return [];
    const rows = await db
      .select(MATCH)
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(
        and(
          MATCHABLE(workspaceId, issueId, currentUser(request).id),
          inArray(issues.id, [...scores.keys()]),
        ),
      );
    return rows
      .map((row) => ({ ...row, score: scores.get(row.id) ?? null }))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }

  serve(
    app,
    contracts['triage.similar'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:create'), similarLimit] },
    async (request, { params: { issueId }, query }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
      const rows = query.q
        ? (await matchingWords(workspaceId, issueId, query.q, currentUser(request).id)).map(
            (row) => ({
              ...row,
              score: null,
            }),
          )
        : await matchingModel(request, workspaceId, issueId);
      return {
        matches: rows.map(({ number, projectKey, ...row }) => ({
          ...row,
          key: `${projectKey}-${number}`,
        })),
      };
    },
  );

  serve(
    app,
    contracts['triage.snooze'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { issueId }, body }) => {
      decider(request);
      const { workspaceId } = currentMembership(request);
      const until = new Date(body.until);
      const now = Date.now();
      if (until.getTime() <= now || until.getTime() > now + TRIAGE_SNOOZE_DAYS_MAX * DAY_MS) {
        throw ApiError.badRequest(
          `Snooze until a moment in the next ${TRIAGE_SNOOZE_DAYS_MAX} days`,
          'bad_snooze',
        );
      }
      const issue = await issueWithKey(db, workspaceId, issueId, currentUser(request).id);
      await db.transaction(async (tx) => {
        await holdUndecided(tx, workspaceId, issue.id);
        await tx.update(issues).set({ triageSnoozedUntil: until }).where(eq(issues.id, issue.id));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.triage_snoozed',
          payload: { key: issue.key, title: issue.title, until: until.toISOString() },
        });
      });
      return { snoozedUntil: until };
    },
  );

  serve(
    app,
    contracts['triage.unsnooze'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { issueId } }) => {
      decider(request);
      const { workspaceId } = currentMembership(request);
      const issue = await issueWithKey(db, workspaceId, issueId, currentUser(request).id);
      await db.transaction(async (tx) => {
        await holdUndecided(tx, workspaceId, issue.id);
        await tx
          .update(issues)
          .set({ triageSnoozedUntil: null })
          .where(and(eq(issues.id, issue.id), sql`${issues.triageSnoozedUntil} is not null`));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.triage_unsnoozed',
          payload: { key: issue.key, title: issue.title },
        });
      });
      return undefined;
    },
  );
}
