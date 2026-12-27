import type { AuthenticatedUser } from '@robis/auth';
import {
  agentHandoffs,
  type Database,
  issuePullRequests,
  mayReadIssue,
  pgErrorCode,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  can,
  contracts,
  githubPullRequest,
  HANDOFF_NOTES_MAX,
  HANDOFFS_LISTED,
  type HandoffStatus,
  handoffBranchName,
  isClosed,
  isUuid,
  mayHandTo,
} from '@robis/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { connectedRepository, NOT_FROM_GITHUB } from '../github/connected-repos.ts';
import { buildBrief } from '../handoffs/brief.ts';
import {
  briefFacts,
  eligibleAgents,
  type HandoffRow,
  handoffById,
  handoffRows,
  issueWithKey,
  refsOf,
  wireHandoff,
  workspaceAgents,
} from '../handoffs/facts.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { insertComment } from './comments.ts';
import { applyIssueUpdate } from './issue-writes.ts';

/**
 * Handing an issue to a coding agent. A person hands it to one of the
 * workspace's agents (it becomes the issue's delegate) or calls it off; the
 * agent, with its own token, lists what waits for it, picks one up for a
 * brief, reports progress as comments and finishes. Robis makes no model
 * call: the agent is the person's own, working through the MCP server.
 *
 * An agent never hands off, and a person never picks up. A person hands
 * work only to an agent they added, unless they are an admin. An agent
 * reads only hand-offs to itself: anyone else's, here or in another
 * workspace, is the same 404 as one that does not exist.
 */

/** Hand-offs made or called off by one person in a minute. */
const PERSON_WRITES_PER_MINUTE = 30;
/** An agent's pick-ups, reports and finishes in a minute. */
const AGENT_WRITES_PER_MINUTE = 60;
/** How often an agent may ask what waits for it, a minute. */
const AGENT_LISTS_PER_MINUTE = 120;
/** Characters of the issue's title a pull request linked from a hand-off shows. */
const PULL_TITLE_MAX = 300;

const OPEN: readonly HandoffStatus[] = ['queued', 'picked_up'];

function assertPerson(user: AuthenticatedUser) {
  if (user.kind === 'agent') {
    throw ApiError.forbidden('An agent cannot hand work to an agent; a person does');
  }
}

function assertAgent(user: AuthenticatedUser) {
  if (user.kind !== 'agent') {
    throw ApiError.forbidden('Only the agent it was handed to works on a hand-off');
  }
}

const notFound = () => ApiError.notFound('Hand-off not found');

/** The person asking, and whether they may hand work to any agent here. */
function asker(request: FastifyRequest) {
  return {
    id: currentUser(request).id,
    isAdmin: can(currentMembership(request).role, 'agent:manage'),
  };
}

/** The agent asked for, if this person may hand it work; 400 for no agent, 403 for another's. */
async function chosenAgent(db: Database, request: FastifyRequest, agentId: string) {
  const agents = await workspaceAgents(db, currentMembership(request).workspaceId);
  const agent = agents.find((one) => one.id === agentId);
  if (!agent) throw ApiError.badRequest('Choose one of this workspace’s agents', 'not_an_agent');
  if (!mayHandTo(agent, asker(request))) {
    throw new ApiError(
      403,
      'not_your_agent',
      'Only the person who added that agent, or an admin, may hand it work',
    );
  }
  return agent;
}

/** A hand-off to the agent asking, in this workspace; anything else is not found. */
async function ownHandoff(db: Database, request: FastifyRequest, handoffId: string) {
  const user = currentUser(request);
  assertAgent(user);
  if (!isUuid(handoffId)) throw notFound();
  const row = await handoffById(db, currentMembership(request).workspaceId, handoffId);
  if (!row || row.agentId !== user.id) throw notFound();
  return row;
}

/** Tell open issue pages and boards the issue's hand-off moved. */
async function announce(
  db: Database,
  request: FastifyRequest,
  issue: { id: string; projectId: string },
) {
  await publishEvent(db, {
    type: 'issue.updated',
    workspaceId: currentMembership(request).workspaceId,
    projectId: issue.projectId,
    issueId: issue.id,
    actorId: currentUser(request).id,
  });
}

/**
 * Move a hand-off from one of `from` to `to`, only if it is still in one:
 * two calls at once cannot both take it. False when it had moved on.
 */
async function move(
  tx: Tx,
  workspaceId: string,
  handoffId: string,
  from: readonly HandoffStatus[],
  set: Partial<typeof agentHandoffs.$inferInsert> & { status: HandoffStatus },
): Promise<boolean> {
  const moved = await tx
    .update(agentHandoffs)
    .set({ ...set, updatedAt: new Date() })
    .where(
      and(
        eq(agentHandoffs.id, handoffId),
        eq(agentHandoffs.workspaceId, workspaceId),
        inArray(agentHandoffs.status, [...from]),
      ),
    )
    .returning({ id: agentHandoffs.id });
  return moved.length > 0;
}

const closed = () =>
  ApiError.conflict('That hand-off is finished or was called off', 'handoff_closed');

/** The trail's record of a hand-off moving, named by the issue it is on. */
async function recordMove(
  tx: Tx,
  request: FastifyRequest,
  eventType: 'handoff.created' | 'handoff.cancelled' | 'handoff.picked_up' | 'handoff.finished',
  issue: { id: string; key: string; title: string },
  row: Pick<HandoffRow, 'id' | 'agentId'>,
) {
  await recordAudit(tx, auditActor(request), {
    workspaceId: currentMembership(request).workspaceId,
    entityType: 'issue',
    entityId: issue.id,
    eventType,
    payload: { key: issue.key, title: issue.title, handoffId: row.id, agentId: row.agentId },
  });
}

/** The issue a hand-off is on, which is in this workspace while the hand-off is. */
async function issueOf(db: Database, workspaceId: string, issueId: string, viewerId: string) {
  const issue = await issueWithKey(db, workspaceId, issueId, viewerId);
  if (!issue) throw ApiError.notFound('Issue not found');
  return issue;
}

/**
 * A GitHub pull request named at the finish, shown on the issue as one the
 * webhook linked would be, but only when it is in a repository of the
 * workspace's GitHub connection: anywhere else, it stays on the hand-off
 * alone, so an agent cannot plant an open pull request from a repository
 * nobody connected. Its time is the earliest there is, so GitHub's own
 * first delivery about it replaces what is guessed here.
 */
async function linkPullRequest(
  tx: Tx,
  workspaceId: string,
  issue: { id: string; title: string },
  pull: { repo: string; number: number },
) {
  const repo = await connectedRepository(tx, workspaceId, pull.repo);
  if (!repo) return;
  await tx
    .insert(issuePullRequests)
    .values({
      issueId: issue.id,
      workspaceId,
      repo,
      number: pull.number,
      title: issue.title.slice(0, PULL_TITLE_MAX),
      url: `https://github.com/${repo}/pull/${pull.number}`,
      state: 'open',
      githubUpdatedAt: NOT_FROM_GITHUB,
    })
    .onConflictDoNothing();
}

/**
 * The agent's hand-off held for this transaction, so a cancel or another
 * call cannot move it underneath: it must still be picked up.
 */
async function holdPickedUp(tx: Tx, workspaceId: string, handoffId: string) {
  const [held] = await tx
    .select({ status: agentHandoffs.status, notes: agentHandoffs.notes })
    .from(agentHandoffs)
    .where(and(eq(agentHandoffs.id, handoffId), eq(agentHandoffs.workspaceId, workspaceId)))
    .for('update');
  if (held?.status === 'queued') throw notPickedUp();
  if (held?.status !== 'picked_up') throw closed();
  return held;
}

const notPickedUp = () =>
  ApiError.conflict('Pick it up first, with handoff_pick_up', 'not_picked_up');

/**
 * The agent is the issue's delegate while it has the issue, set and let go
 * through the issue's own write path; let go only while still this agent.
 */
async function moveDelegate(
  tx: Tx,
  request: FastifyRequest,
  issue: { id: string; key: string; title: string },
  change: { to: string } | { release: string },
) {
  await applyIssueUpdate(tx, auditActor(request), {
    workspaceId: currentMembership(request).workspaceId,
    issueId: issue.id,
    input: {},
    delegateId: null,
    handoffDelegate: change,
    issueKey: issue.key,
    title: issue.title,
    previous: {},
  });
}

export async function handoffRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const personWrites = rateLimit({
    name: 'handoffs',
    limit: PERSON_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const agentWrites = rateLimit({
    name: 'handoff-agent',
    limit: AGENT_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const agentLists = rateLimit({
    name: 'handoff-list',
    limit: AGENT_LISTS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['handoffs.forIssue'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(params.issueId)) throw ApiError.notFound('Issue not found');
      await issueOf(db, workspaceId, params.issueId, currentUser(request).id);
      const [rows, agents] = await Promise.all([
        handoffRows(db, workspaceId, eq(agentHandoffs.issueId, params.issueId)),
        eligibleAgents(db, workspaceId, asker(request)),
      ]);
      return { handoffs: rows.map(wireHandoff), agents };
    },
  );

  serve(
    app,
    contracts['handoffs.create'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), personWrites] },
    async (request, { params, body }) => {
      const user = currentUser(request);
      assertPerson(user);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(params.issueId)) throw ApiError.notFound('Issue not found');
      const issue = await issueOf(db, workspaceId, params.issueId, currentUser(request).id);
      if (issue.triageEnteredAt) {
        throw ApiError.conflict('That issue is waiting in triage: accept it first', 'in_triage');
      }
      if (isClosed(issue.status)) {
        throw ApiError.conflict('That issue is done or cancelled: reopen it first', 'issue_closed');
      }
      await chosenAgent(db, request, body.agentId);
      // An agent not on the issue's private board could not read what it is handed.
      if (!(await mayReadIssue(db, workspaceId, issue.id, body.agentId))) {
        throw ApiError.badRequest(
          'That agent is not on this board: add it to the board first',
          'agent_not_on_board',
        );
      }

      const id = await db
        .transaction(async (tx) => {
          const [row] = await tx
            .insert(agentHandoffs)
            .values({
              workspaceId,
              issueId: issue.id,
              agentId: body.agentId,
              askedBy: user.id,
              instructions: body.instructions?.trim() || null,
              branch: handoffBranchName(issue.key, issue.title),
            })
            .returning({ id: agentHandoffs.id, agentId: agentHandoffs.agentId });
          // The agent is the issue's delegate from now on; the assignee stays a person.
          await moveDelegate(tx, request, issue, { to: body.agentId });
          await recordMove(tx, request, 'handoff.created', issue, row!);
          return row!.id;
        })
        .catch((error: unknown) => {
          if (pgErrorCode(error) === '23505') {
            throw ApiError.conflict(
              'That issue is already with an agent: call that off first',
              'handoff_open',
            );
          }
          throw error;
        });

      await announce(db, request, issue);
      const row = await handoffById(db, workspaceId, id);
      return { handoff: wireHandoff(row!) };
    },
  );

  serve(
    app,
    contracts['handoffs.cancel'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), personWrites] },
    async (request, { params }) => {
      assertPerson(currentUser(request));
      const { workspaceId } = currentMembership(request);
      if (!isUuid(params.handoffId)) throw notFound();
      const row = await handoffById(db, workspaceId, params.handoffId);
      if (!row) throw notFound();
      const issue = await issueOf(db, workspaceId, row.issueId, currentUser(request).id);
      await db.transaction(async (tx) => {
        const now = new Date();
        const moved = await move(tx, workspaceId, row.id, OPEN, {
          status: 'cancelled',
          finishedAt: now,
        });
        if (!moved) throw closed();
        await moveDelegate(tx, request, issue, { release: row.agentId });
        await recordMove(tx, request, 'handoff.cancelled', issue, row);
      });
      await announce(db, request, issue);
      return { handoff: wireHandoff((await handoffById(db, workspaceId, row.id))!) };
    },
  );

  serve(
    app,
    contracts['handoffs.mine'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), agentLists] },
    async (request) => {
      const user = currentUser(request);
      assertAgent(user);
      const { workspaceId } = currentMembership(request);
      const rows = await handoffRows(
        db,
        workspaceId,
        and(eq(agentHandoffs.agentId, user.id), inArray(agentHandoffs.status, [...OPEN]))!,
        HANDOFFS_LISTED,
      );
      const refs = await refsOf(
        db,
        workspaceId,
        rows.map((row) => row.issueId),
        user.id,
      );
      // Oldest first: the order to work through them in.
      const listed = [...rows].reverse().flatMap((row) => {
        const issue = refs.get(row.issueId);
        if (!issue) return [];
        return [
          {
            id: row.id,
            issueId: row.issueId,
            issueKey: issue.key,
            title: issue.title,
            status: row.status,
            instructions: row.instructions,
            branch: row.branch,
            askedByName: row.askedByName,
            createdAt: row.createdAt,
          },
        ];
      });
      return { handoffs: listed };
    },
  );

  serve(
    app,
    contracts['handoffs.pickUp'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), agentWrites] },
    async (request, { params }) => {
      const { workspaceId } = currentMembership(request);
      const row = await ownHandoff(db, request, params.handoffId);
      if (!OPEN.includes(row.status)) throw closed();
      const issue = await issueOf(db, workspaceId, row.issueId, currentUser(request).id);
      if (row.status === 'queued') {
        const took = await db.transaction(async (tx) => {
          const moved = await move(tx, workspaceId, row.id, ['queued'], {
            status: 'picked_up',
            pickedUpAt: new Date(),
          });
          if (moved) await recordMove(tx, request, 'handoff.picked_up', issue, row);
          return moved;
        });
        if (took) await announce(db, request, issue);
      }
      // Read again: picked up now, or by a call a moment before this one.
      const current = await handoffById(db, workspaceId, row.id);
      if (!current || !OPEN.includes(current.status)) throw closed();
      const facts = await briefFacts(db, workspaceId, current);
      if (!facts) throw ApiError.notFound('Issue not found');
      return { brief: buildBrief(facts) };
    },
  );

  serve(
    app,
    contracts['handoffs.report'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create'), agentWrites] },
    async (request, { params, body }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const row = await ownHandoff(db, request, params.handoffId);
      if (row.status === 'queued') throw notPickedUp();
      if (row.status !== 'picked_up') throw closed();
      const issue = await issueOf(db, workspaceId, row.issueId, currentUser(request).id);
      // Through the ledger when the agent sends a key: a retried note is posted once.
      return withIdempotency(db, request, reply, 201, async () => {
        const comment = await db.transaction(async (tx) => {
          // Read again under a lock: it may have been called off since.
          const held = await holdPickedUp(tx, workspaceId, row.id);
          if (held.notes >= HANDOFF_NOTES_MAX) {
            throw ApiError.conflict(
              `A hand-off takes at most ${HANDOFF_NOTES_MAX} notes: finish it, or ask a person on the issue`,
              'too_many_notes',
            );
          }
          await tx
            .update(agentHandoffs)
            .set({ notes: sql`${agentHandoffs.notes} + 1`, updatedAt: new Date() })
            .where(and(eq(agentHandoffs.id, row.id), eq(agentHandoffs.workspaceId, workspaceId)));
          return insertComment(tx, auditActor(request), user, {
            workspaceId,
            issueId: issue.id,
            body: body.note,
          });
        });
        await publishEvent(db, {
          type: 'comment.created',
          workspaceId,
          issueId: issue.id,
          actorId: user.id,
        });
        return shape(contracts['handoffs.report'], { commentId: comment.id });
      });
    },
  );

  serve(
    app,
    contracts['handoffs.finish'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create'), agentWrites] },
    async (request, { params, body }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const row = await ownHandoff(db, request, params.handoffId);
      if (row.status === 'queued') throw notPickedUp();
      if (row.status !== 'picked_up') throw closed();
      const issue = await issueOf(db, workspaceId, row.issueId, currentUser(request).id);
      // Only ever kept in its one form, without a query or a fragment.
      const pull = body.pullRequestUrl ? githubPullRequest(body.pullRequestUrl) : null;
      return withIdempotency(db, request, reply, 200, async () => {
        await db.transaction(async (tx) => {
          // Read again under a lock: it may have been called off since.
          await holdPickedUp(tx, workspaceId, row.id);
          const moved = await move(tx, workspaceId, row.id, ['picked_up'], {
            status: 'done',
            summary: body.summary,
            pullRequestUrl: pull?.url ?? null,
            finishedAt: new Date(),
          });
          if (!moved) throw closed();
          const words = pull ? `${body.summary}\n\nPull request: ${pull.url}` : body.summary;
          await insertComment(tx, auditActor(request), user, {
            workspaceId,
            issueId: issue.id,
            body: words,
          });
          if (pull) await linkPullRequest(tx, workspaceId, issue, pull);
          await moveDelegate(tx, request, issue, { release: row.agentId });
          await recordMove(tx, request, 'handoff.finished', issue, row);
        });
        await publishEvent(db, {
          type: 'comment.created',
          workspaceId,
          issueId: issue.id,
          actorId: user.id,
        });
        await announce(db, request, issue);
        const done = await handoffById(db, workspaceId, row.id);
        return shape(contracts['handoffs.finish'], { handoff: wireHandoff(done!) });
      });
    },
  );
}
