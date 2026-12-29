import {
  type AuditActor,
  type Database,
  decisionFollows,
  decisions,
  recordAudit,
  type Tx,
  workspaces,
} from '@robis/database';
import {
  can,
  contracts,
  DECISION_DISSENT_PER_MINUTE,
  DECISION_WORD_FIELDS,
  DECISIONS_LIST_MAX,
  DECISIONS_PER_MINUTE,
  type DecisionActor,
  type DecisionState,
  decisionKey,
  decisionNumberOf,
  editRefusal,
  isUuid,
  mayActOnDecision,
  mayDissent,
  mayKeepDecision,
} from '@robis/shared';
import { and, asc, desc, eq, inArray, isNotNull, lte, type SQL, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { dissentOf, recordDissent } from '../decisions/dissent.ts';
import { decisionsNaming, sourcesFor, sourceVisible } from '../decisions/sources.ts';
import {
  decisionDetail,
  decisionIn,
  decisionVisibleTo,
  readerObserves,
  summaries,
  summaryOf,
} from '../decisions/store.ts';
import { verifyDecision } from '../decisions/verify.ts';
import {
  checkOwner,
  decideDecision,
  linkSource,
  proposeDecision,
  replaceOptions,
  tellFollowers,
  type Writer,
} from '../decisions/write.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { readableWorkspaces } from './overview.ts';
import { loadProject } from './projects.ts';

/** Reads of your own revisit days a minute: the home and its refreshes, not a script. */
const READS_PER_MINUTE = 120;
/** Decisions the home lists at most, across every workspace. */
const REVISIT_SHOWN = 20;

/** Who is reading or acting, as the decision rules see them. */
function readerOf(request: FastifyRequest): DecisionActor {
  const user = currentUser(request);
  return { id: user.id, role: currentMembership(request).role, agent: user.kind === 'agent' };
}

function writerOf(request: FastifyRequest): Writer {
  const reader = readerOf(request);
  return { actor: auditActor(request), reader, agent: reader.agent };
}

/** A decision id from a path: one that is not a uuid is simply not here. */
function decisionIdOf(decisionId: string): string {
  if (!isUuid(decisionId)) throw ApiError.notFound('Decision not found');
  return decisionId;
}

/** The list's filters, every one kept to this workspace. */
function listWhere(
  workspaceId: string,
  query: { projectId?: string; status?: string; ownerId?: string; revisitBy?: string },
): SQL {
  const parts: SQL[] = [eq(decisions.workspaceId, workspaceId)];
  if (query.projectId) parts.push(eq(decisions.projectId, query.projectId));
  if (query.status) parts.push(sql`${decisions.status} = ${query.status}`);
  if (query.ownerId) parts.push(eq(decisions.ownerId, query.ownerId));
  if (query.revisitBy) {
    parts.push(isNotNull(decisions.revisitOn), lte(decisions.revisitOn, query.revisitBy));
    // Replaced decisions are not looked at again; their replacement is.
    parts.push(inArray(decisions.status, ['proposed', 'decided']));
  }
  return and(...parts)!;
}

/**
 * Decisions: proposed by members (and agents, over MCP), decided by their
 * owner or an admin, never by an agent; corrected by a newer decision that
 * supersedes or reverses them once decided. Read by anyone who reads the
 * workspace, guests included; a stranger gets 404. Sources show only to
 * people who may read them, and a direct message is never one. Each step
 * is an audit event in the same transaction; names of people stay out of
 * the events' payloads, in their personal fields, so erasure reaches them.
 */
/**
 * Who may change what. Words (only while proposed) by whoever proposed it,
 * its owner or an admin. Its owner only by whoever keeps it (its owner or
 * an admin), or by whoever proposed it while it has none, so nobody takes
 * a decision over to decide it themselves. Its day to look again by the
 * same people as its words while proposed, then by whoever keeps it.
 */
function refuseChange(
  row: { state: DecisionState; ownerId: string | null; proposedById: string | null },
  body: Readonly<Record<string, unknown>> & { ownerId?: string | null },
  reader: DecisionActor,
) {
  const people = { ownerId: row.ownerId, proposedById: row.proposedById };
  const words = DECISION_WORD_FIELDS.some((field) => body[field] !== undefined);
  if (words && !mayActOnDecision(row.state, people, reader, 'edit')) throw ApiError.forbidden();
  if (
    body.ownerId !== undefined &&
    body.ownerId !== row.ownerId &&
    !mayKeepDecision(people, reader, { naming: true })
  ) {
    throw ApiError.forbidden('Only its owner or an admin may hand it to someone else');
  }
  if (
    body.revisitOn !== undefined &&
    !(row.state === 'proposed' && mayActOnDecision('proposed', people, reader, 'edit')) &&
    !mayKeepDecision(people, reader)
  ) {
    throw ApiError.forbidden('Only its owner or an admin may change when to look again');
  }
}

/** The fields a decision's edit may change, as its contract has them. */
export type DecisionEdit = Readonly<{
  title?: string;
  statement?: string;
  rationale?: string | null;
  confidence?: (typeof decisions.$inferInsert)['confidence'];
  ownerId?: string | null;
  projectId?: string | null;
  revisitOn?: string | null;
  options?: Parameters<typeof replaceOptions>[3];
}>;

/**
 * Change a decision, as its edit route does and as a handover does when it
 * hands a decision to someone else: refused as the route refuses it, its
 * row held for the change, recorded in the trail with the fields named.
 */
export async function applyDecisionUpdate(
  tx: Tx,
  actor: AuditActor,
  reader: DecisionActor,
  { workspaceId, id, body }: { workspaceId: string; id: string; body: DecisionEdit },
) {
  const row = await decisionIn(tx, workspaceId, id, reader.id, { lock: true });
  if (editRefusal(row.state, body) === 'decided') {
    throw ApiError.conflict(
      'A decided decision’s words never change; supersede it with a new one',
      'decided',
    );
  }
  refuseChange(row, body, reader);
  await checkOwner(tx, workspaceId, body.ownerId);
  const project = body.projectId
    ? await loadProject(tx, workspaceId, body.projectId, reader.id)
    : null;
  const { options, ...fields } = body;
  await tx
    .update(decisions)
    .set({
      ...fields,
      ...(body.projectId !== undefined ? { projectId: project?.id ?? null } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(decisions.id, row.id), eq(decisions.workspaceId, workspaceId)));
  if (options) await replaceOptions(tx, workspaceId, row.id, options);
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'decision',
    entityId: row.id,
    eventType: 'decision.edited',
    // Which fields, never the words themselves: those are on the decision.
    payload: {
      number: row.number,
      key: decisionKey(row.number),
      title: body.title ?? row.title,
      fields: Object.keys(body).sort(),
    },
  });
  return row;
}

export async function decisionRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'decisions', limit: DECISIONS_PER_MINUTE, windowMs: 60_000 });
  const dissentLimited = rateLimit({
    name: 'decision-dissent',
    limit: DECISION_DISSENT_PER_MINUTE,
    windowMs: 60_000,
  });
  const readLimited = rateLimit({
    name: 'decisions-read',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['decisions.list'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read')] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const where = listWhere(workspaceId, query);
      const text = query.q?.replaceAll('\u0000', '').trim();
      if (text) {
        const match = sql`${decisions.searchVector} @@ websearch_to_tsquery('english', ${text})`;
        const rows = await summaries(db, and(where, match), currentUser(request).id)
          .orderBy(
            desc(sql`ts_rank(${decisions.searchVector}, websearch_to_tsquery('english', ${text}))`),
            desc(decisions.number),
          )
          .limit(DECISIONS_LIST_MAX);
        return { decisions: rows.map(summaryOf) };
      }
      const rows = await summaries(db, where, currentUser(request).id)
        .orderBy(
          query.revisitBy ? asc(decisions.revisitOn) : desc(decisions.number),
          desc(decisions.number),
        )
        .limit(DECISIONS_LIST_MAX);
      return { decisions: rows.map(summaryOf) };
    },
  );

  serve(
    app,
    contracts['decisions.get'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read')] },
    async (request, { params: { decisionId } }) => {
      const { workspaceId } = currentMembership(request);
      return decisionDetail(db, workspaceId, decisionIdOf(decisionId), readerOf(request));
    },
  );

  serve(
    app,
    contracts['decisions.byKey'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read')] },
    async (request, { params: { key } }) => {
      const { workspaceId } = currentMembership(request);
      const number = decisionNumberOf(key);
      if (number === null) throw ApiError.notFound('Decision not found');
      const [row] = await summaries(
        db,
        and(eq(decisions.workspaceId, workspaceId), eq(decisions.number, number)),
        currentUser(request).id,
      );
      if (!row) throw ApiError.notFound('Decision not found');
      return { decision: summaryOf(row) };
    },
  );

  serve(
    app,
    contracts['decisions.linked'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read')] },
    async (request, { query: { kind, refId } }) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      // A thing on a private board the viewer is not on names no decisions for them.
      if (!(await sourceVisible(db, workspaceId, kind, refId, viewerId))) return { decisions: [] };
      const ids = await decisionsNaming(db, workspaceId, kind, refId);
      if (ids.length === 0) return { decisions: [] };
      const rows = await summaries(
        db,
        and(eq(decisions.workspaceId, workspaceId), inArray(decisions.id, ids)),
        viewerId,
      ).orderBy(desc(decisions.number));
      return { decisions: rows.map(summaryOf) };
    },
  );

  serve(
    app,
    contracts['decisions.create'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:propose'), limited] },
    async (request, { body }, reply) => {
      const { workspaceId } = currentMembership(request);
      // An agent retrying over MCP sends the same key: the decision is proposed once.
      return withIdempotency(db, request, reply, 201, async () => {
        const id = await db.transaction((tx) =>
          proposeDecision(tx, workspaceId, writerOf(request), body),
        );
        return decisionDetail(db, workspaceId, id, readerOf(request));
      });
    },
  );

  for (const [name, how] of [
    ['decisions.supersede', 'supersede'],
    ['decisions.reverse', 'reverse'],
  ] as const) {
    serve(
      app,
      contracts[name],
      { preHandler: [requireAuth, requireMembership(db, 'decision:supersede'), limited] },
      async (request, { params: { decisionId }, body }) => {
        const { workspaceId } = currentMembership(request);
        const target = await decisionIn(
          db,
          workspaceId,
          decisionIdOf(decisionId),
          currentUser(request).id,
        );
        const people = { ownerId: target.ownerId, proposedById: target.proposedById };
        if (!mayActOnDecision(target.state, people, readerOf(request), how)) {
          throw ApiError.conflict(
            'Only a decided decision can be superseded or reversed',
            'not_decided',
          );
        }
        const id = await db.transaction((tx) =>
          proposeDecision(tx, workspaceId, writerOf(request), body, { id: target.id, how }),
        );
        return decisionDetail(db, workspaceId, id, readerOf(request));
      },
    );
  }

  serve(
    app,
    contracts['decisions.update'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:propose'), limited] },
    async (request, { params: { decisionId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = readerOf(request);
      const id = decisionIdOf(decisionId);
      await db.transaction((tx) =>
        applyDecisionUpdate(tx, auditActor(request), reader, { workspaceId, id, body }),
      );
      return decisionDetail(db, workspaceId, id, reader);
    },
  );

  serve(
    app,
    contracts['decisions.decide'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:decide'), limited] },
    async (request, { params: { decisionId } }) => {
      const { workspaceId } = currentMembership(request);
      const reader = readerOf(request);
      const id = decisionIdOf(decisionId);
      const before = await decisionIn(db, workspaceId, id, currentUser(request).id);
      const people = { ownerId: before.ownerId, proposedById: before.proposedById };
      if (before.state === 'proposed' && !mayActOnDecision('proposed', people, reader, 'decide')) {
        throw ApiError.forbidden('Only its owner or an admin may decide it');
      }
      const user = currentUser(request);
      const decided = await db.transaction((tx) =>
        decideDecision(tx, workspaceId, id, { ...auditActor(request), id: user.id }, reader),
      );
      if (decided.replaced) {
        try {
          await tellFollowers(db, workspaceId, user.id, decided.replaced);
        } catch (error) {
          // Decided and recorded; a notice that failed is logged, not a failed decision.
          request.log.warn({ err: error, decisionId: id }, 'decision notices not sent');
        }
      }
      return decisionDetail(db, workspaceId, id, reader);
    },
  );

  serve(
    app,
    contracts['decisions.follow'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read'), limited] },
    async (request, { params: { decisionId }, body: { following } }) => {
      const { workspaceId } = currentMembership(request);
      const reader = readerOf(request);
      const row = await decisionIn(
        db,
        workspaceId,
        decisionIdOf(decisionId),
        currentUser(request).id,
      );
      const people = { ownerId: row.ownerId, proposedById: row.proposedById };
      if (!mayActOnDecision(row.state, people, reader, 'follow')) throw ApiError.forbidden();
      if (following) {
        await db
          .insert(decisionFollows)
          .values({ decisionId: row.id, userId: reader.id, workspaceId })
          .onConflictDoNothing();
      } else {
        await db
          .delete(decisionFollows)
          .where(
            and(
              eq(decisionFollows.decisionId, row.id),
              eq(decisionFollows.userId, reader.id),
              eq(decisionFollows.workspaceId, workspaceId),
            ),
          );
      }
      return { following };
    },
  );

  serve(
    app,
    contracts['decisions.verify'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read')] },
    async (request, { params: { decisionId } }) => {
      const { workspaceId } = currentMembership(request);
      const verified = await verifyDecision(db, workspaceId, decisionIdOf(decisionId));
      if (!verified) throw ApiError.notFound('Decision not found');
      return verified;
    },
  );

  serve(
    app,
    contracts['decisions.sources'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read')] },
    async (request, { params: { decisionId } }) => {
      const { workspaceId } = currentMembership(request);
      const row = await decisionIn(
        db,
        workspaceId,
        decisionIdOf(decisionId),
        currentUser(request).id,
      );
      return { sources: await sourcesFor(db, workspaceId, row.id, readerOf(request)) };
    },
  );

  serve(
    app,
    contracts['decisions.addSource'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:propose'), limited] },
    async (request, { params: { decisionId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = readerOf(request);
      const id = decisionIdOf(decisionId);
      await db.transaction(async (tx) => {
        const row = await decisionIn(tx, workspaceId, id, currentUser(request).id, { lock: true });
        const people = { ownerId: row.ownerId, proposedById: row.proposedById };
        if (!mayActOnDecision(row.state, people, reader, 'add_source')) {
          throw ApiError.forbidden();
        }
        return linkSource(tx, writerOf(request), row, body);
      });
      return { sources: await sourcesFor(db, workspaceId, id, reader) };
    },
  );

  /*
   * Recorded dissent (X1): anyone who reads the decision, but an agent or
   * the course observer. A stranger, or someone off its private board, got
   * a 404 from `decisionIn` before anything else. There is no route that
   * edits or removes one, on purpose: dissent stands as written.
   */
  serve(
    app,
    contracts['decisions.dissent'],
    { preHandler: [requireAuth, requireMembership(db, 'decision:read'), dissentLimited] },
    async (request, { params: { decisionId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const reader = readerOf(request);
      const id = decisionIdOf(decisionId);
      const observer = await readerObserves(db, workspaceId, reader);
      await db.transaction(async (tx) => {
        const row = await decisionIn(tx, workspaceId, id, reader.id, { lock: true });
        // Replaced is a 409 from `recordDissent`; who is asking is a 403 here.
        const asOpen = row.state === 'proposed' ? row.state : 'decided';
        if (!mayDissent(asOpen, { role: reader.role, agent: reader.agent, observer })) {
          throw ApiError.forbidden(
            observer
              ? 'The observer reads a team’s decisions and does not take part in them'
              : 'An agent cannot record dissent; a person does',
          );
        }
        await recordDissent(tx, { ...auditActor(request), id: reader.id }, row, body);
      });
      return { dissent: await dissentOf(db, workspaceId, id) };
    },
  );

  serve(
    app,
    contracts['decisions.revisitMine'],
    { preHandler: [requireAuth, requirePicture, readLimited] },
    async (request) => {
      const user = currentUser(request);
      const readable = (await readableWorkspaces(db, user)).filter((w) =>
        can(w.role, 'decision:read'),
      );
      if (readable.length === 0) return { decisions: [] };
      const rows = await db
        .select({ summary: decisions, workspaceName: workspaces.name })
        .from(decisions)
        .innerJoin(workspaces, eq(workspaces.id, decisions.workspaceId))
        .where(
          and(
            eq(decisions.ownerId, user.id),
            eq(decisions.status, 'decided'),
            // Their own, but kept on a private board they have since come off.
            decisionVisibleTo(user.id),
            isNotNull(decisions.revisitOn),
            inArray(
              decisions.workspaceId,
              readable.map((w) => w.id),
            ),
          ),
        )
        .orderBy(asc(decisions.revisitOn), asc(decisions.number))
        .limit(REVISIT_SHOWN);
      return {
        decisions: rows.map(({ summary: row, workspaceName }) => ({
          ...summaryOf({
            id: row.id,
            number: row.number,
            title: row.title,
            statement: row.statement,
            status: row.status,
            confidence: row.confidence,
            projectId: row.projectId,
            ownerId: row.ownerId,
            ownerName: user.name,
            proposedById: row.proposedById,
            decidedAt: row.decidedAt,
            revisitOn: row.revisitOn,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          }),
          workspaceId: row.workspaceId,
          workspaceName,
        })),
      };
    },
  );
}
