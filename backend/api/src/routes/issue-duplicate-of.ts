import {
  auditEvents,
  customerRequests,
  type Database,
  type Executor,
  holdLock,
  issues,
  issueWatchers,
  projectRowVisibleTo,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import { CUSTOMERS_PER_ISSUE_MAX, contracts, isUuid } from '@robis/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { requestsToMove, statusAfterUnmark, statusBeforeMark } from '../issues/duplicate-rules.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { customersLockKey } from './customers.ts';
import { applyIssueUpdate, delegateOf } from './issue-writes.ts';

/**
 * How many steps a chain of duplicates is followed when looking for a loop.
 * Far past any real chain; one not ending within it is refused, so no chain
 * is ever too long to check.
 */
const CHAIN_MAX = 50;

/** Marks within one workspace, one at a time, so two at once cannot make a loop. */
const lockKey = (workspaceId: string) => `issue-duplicates:${workspaceId}`;

const KEYED = {
  id: issues.id,
  projectId: issues.projectId,
  number: issues.number,
  title: issues.title,
  status: issues.status,
  triageEnteredAt: issues.triageEnteredAt,
  projectKey: projects.key,
};

/**
 * An issue of the workspace with its board's key; not found anywhere else,
 * nor on a private board the viewer is not on (null: Robis's own lookup of
 * a mark already made).
 */
async function keyedIssue(
  db: Executor,
  workspaceId: string,
  issueId: string,
  viewerId: string | null,
) {
  if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
  const [row] = await db
    .select(KEYED)
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        viewerId ? projectRowVisibleTo(viewerId) : undefined,
      ),
    )
    .limit(1);
  if (!row) throw ApiError.notFound('Issue not found');
  return { ...row, key: `${row.projectKey}-${row.number}` };
}

type Keyed = Awaited<ReturnType<typeof keyedIssue>>;

/**
 * Follow the chain from the would-be original: meeting the issue itself
 * means the original is already, through any number of steps, a duplicate
 * of it; a chain that does not end within CHAIN_MAX is refused too.
 */
async function assertNoLoop(tx: Tx, workspaceId: string, issueId: string, originalId: string) {
  const [walk] = await tx.execute<{ loops: boolean; ends: boolean }>(sql`
    with recursive chain(id, next, depth) as (
      select id, duplicate_of_id, 1 from issues where id = ${originalId} and workspace_id = ${workspaceId}
      union all
      select i.id, i.duplicate_of_id, chain.depth + 1
        from issues i join chain on i.id = chain.next
       where chain.depth < ${CHAIN_MAX} and i.workspace_id = ${workspaceId}
    )
    select exists (select 1 from chain where id = ${issueId}::uuid) as loops,
           exists (select 1 from chain where next is null) as ends
  `);
  if (walk?.loops) {
    throw ApiError.conflict('That issue is already a duplicate of this one', 'duplicate_loop');
  }
  if (!walk?.ends) {
    throw ApiError.conflict('That issue’s chain of duplicates is too long', 'duplicate_loop');
  }
}

/** The duplicate's customer requests moved to the original, as `requestsToMove` picks them. */
async function moveRequests(tx: Tx, workspaceId: string, fromId: string, toId: string) {
  const asked = await tx
    .select({ customerId: customerRequests.customerId })
    .from(customerRequests)
    .where(and(eq(customerRequests.issueId, fromId), eq(customerRequests.workspaceId, workspaceId)))
    .orderBy(asc(customerRequests.createdAt), asc(customerRequests.customerId));
  if (asked.length === 0) return 0;
  const there = await tx
    .select({ customerId: customerRequests.customerId })
    .from(customerRequests)
    .where(and(eq(customerRequests.issueId, toId), eq(customerRequests.workspaceId, workspaceId)));
  const moving = requestsToMove(
    asked.map((row) => row.customerId),
    there.map((row) => row.customerId),
    CUSTOMERS_PER_ISSUE_MAX,
  );
  if (moving.length === 0) return 0;
  // The same rows, note and all, now on the original.
  const moved = await tx
    .update(customerRequests)
    .set({ issueId: toId })
    .where(
      and(
        eq(customerRequests.issueId, fromId),
        eq(customerRequests.workspaceId, workspaceId),
        inArray(customerRequests.customerId, moving),
      ),
    )
    .returning({ customerId: customerRequests.customerId });
  return moved.length;
}

/** Whoever watches the duplicate watches the original too; still watching the duplicate. */
async function copyWatchers(tx: Tx, workspaceId: string, fromId: string, toId: string) {
  const watching = await tx
    .select({ userId: issueWatchers.userId })
    .from(issueWatchers)
    .where(and(eq(issueWatchers.issueId, fromId), eq(issueWatchers.workspaceId, workspaceId)));
  if (watching.length === 0) return 0;
  const added = await tx
    .insert(issueWatchers)
    .values(watching.map(({ userId }) => ({ userId, issueId: toId, workspaceId })))
    .onConflictDoNothing()
    .returning({ userId: issueWatchers.userId });
  return added.length;
}

/** The issue held for the change: as it is now, not as read before the transaction. */
async function heldIssue(tx: Tx, workspaceId: string, issueId: string) {
  const [held] = await tx
    .select({
      status: issues.status,
      duplicateOfId: issues.duplicateOfId,
      triageEnteredAt: issues.triageEnteredAt,
    })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .for('update');
  if (!held) throw ApiError.notFound('Issue not found');
  return held;
}

const IN_TRIAGE = () =>
  ApiError.conflict('That issue is waiting in triage: decide it there', 'in_triage');

const ORIGINAL_IN_TRIAGE = () =>
  ApiError.badRequest(
    'That issue is still waiting in triage: decide it first',
    'duplicate_in_triage',
  );

/**
 * Mark an issue a duplicate, in one transaction: the mark, its customer
 * requests and watchers to the original, then the move to Cancelled
 * through the same write a status change takes, and the trail on both.
 */
async function mark(tx: Tx, request: FastifyRequest, issue: Keyed, original: Keyed) {
  const { workspaceId } = currentMembership(request);
  await holdLock(tx, lockKey(workspaceId));
  await holdLock(tx, customersLockKey(workspaceId));
  // Both rows in id order, as any writer holding several issues takes them,
  // so two changes touching the same pair cannot each wait on the other.
  await tx
    .select({ id: issues.id })
    .from(issues)
    .where(and(inArray(issues.id, [issue.id, original.id]), eq(issues.workspaceId, workspaceId)))
    .orderBy(asc(issues.id))
    .for('update');
  const held = await heldIssue(tx, workspaceId, issue.id);
  if (held.triageEnteredAt) throw IN_TRIAGE();
  // Marked already: undo first, so Undo still knows the status it had.
  if (held.duplicateOfId) {
    throw ApiError.conflict(
      'That issue is already a duplicate: undo that first',
      'already_duplicate',
    );
  }
  // Held, so it cannot be removed or sent to triage between the check and the save.
  const [still] = await tx
    .select({ status: issues.status, triageEnteredAt: issues.triageEnteredAt })
    .from(issues)
    .where(and(eq(issues.id, original.id), eq(issues.workspaceId, workspaceId)));
  if (!still) throw ApiError.notFound('Issue not found');
  if (still.triageEnteredAt) throw ORIGINAL_IN_TRIAGE();
  await assertNoLoop(tx, workspaceId, issue.id, original.id);

  await tx
    .update(issues)
    .set({ duplicateOfId: original.id, updatedAt: new Date() })
    .where(and(eq(issues.id, issue.id), eq(issues.workspaceId, workspaceId)));
  const requestsMoved = await moveRequests(tx, workspaceId, issue.id, original.id);
  const watchersAdded = await copyWatchers(tx, workspaceId, issue.id, original.id);

  // The trail comes last: recording takes the workspace's audit lock.
  const actor = auditActor(request);
  if (held.status !== 'CANCELED') {
    await applyIssueUpdate(tx, actor, {
      workspaceId,
      issueId: issue.id,
      input: { status: 'CANCELED' },
      delegateId: delegateOf(currentUser(request)),
      issueKey: issue.key,
      title: issue.title,
      previous: { status: held.status },
    });
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'issue',
    entityId: issue.id,
    eventType: 'issue.marked_duplicate',
    // Counts, never which customers: their names stay off the trail here.
    payload: {
      key: issue.key,
      title: issue.title,
      of: original.key,
      was: held.status,
      requestsMoved,
      watchersAdded,
    },
  });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'issue',
    entityId: original.id,
    eventType: 'issue.duplicate_added',
    payload: { key: original.key, title: original.title, duplicate: issue.key },
  });
  const duplicateOf = {
    id: original.id,
    key: original.key,
    title: original.title,
    status: still.status,
  };
  return {
    issue: { id: issue.id, status: 'CANCELED' as const, duplicateOf },
    requestsMoved,
    watchersAdded,
  };
}

/** The status the issue had when it was last marked, from the trail. */
async function statusWhenMarked(tx: Tx, workspaceId: string, issueId: string) {
  const [marked] = await tx
    .select({ payload: auditEvents.payload })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityType, 'issue'),
        eq(auditEvents.entityId, issueId),
        eq(auditEvents.eventType, 'issue.marked_duplicate'),
      ),
    )
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  return statusBeforeMark(marked?.payload);
}

/**
 * Clear the mark, and put the issue back where it stood if the mark is
 * what cancelled it. Says which original it was, to tell that one's page.
 */
async function unmark(tx: Tx, request: FastifyRequest, issue: Keyed) {
  const { workspaceId } = currentMembership(request);
  await holdLock(tx, lockKey(workspaceId));
  const held = await heldIssue(tx, workspaceId, issue.id);
  if (!held.duplicateOfId) return { status: held.status, original: null };
  const back = statusAfterUnmark(held.status, await statusWhenMarked(tx, workspaceId, issue.id));
  const original = await keyedIssue(tx, workspaceId, held.duplicateOfId, null);

  await tx
    .update(issues)
    .set({ duplicateOfId: null, updatedAt: new Date() })
    .where(eq(issues.id, issue.id));
  const actor = auditActor(request);
  if (back) {
    await applyIssueUpdate(tx, actor, {
      workspaceId,
      issueId: issue.id,
      input: { status: back },
      delegateId: delegateOf(currentUser(request)),
      issueKey: issue.key,
      title: issue.title,
      previous: { status: held.status },
    });
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'issue',
    entityId: issue.id,
    eventType: 'issue.unmarked_duplicate',
    payload: { key: issue.key, title: issue.title, of: original.key },
  });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'issue',
    entityId: original.id,
    eventType: 'issue.duplicate_removed',
    payload: { key: original.key, title: original.title, duplicate: issue.key },
  });
  return { status: back ?? held.status, original };
}

/**
 * Marking any issue a duplicate of another in the workspace, from its own
 * page, and undoing it. For whoever may change the board's issues; a guest,
 * who suggests into triage, may not.
 */
export async function issueDuplicateOfRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /** Each issue's board and page hears of the change. */
  async function told(request: FastifyRequest, changed: readonly Keyed[]) {
    const { workspaceId } = currentMembership(request);
    const actorId = currentUser(request).id;
    for (const issue of changed) {
      await publishEvent(db, {
        type: 'issue.updated',
        workspaceId,
        projectId: issue.projectId,
        issueId: issue.id,
        actorId,
      });
    }
  }

  serve(
    app,
    contracts['issues.markDuplicate'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId }, body }, reply) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      const issue = await keyedIssue(db, workspaceId, issueId, viewerId);
      if (body.duplicateOfId.toLowerCase() === issue.id) {
        throw ApiError.badRequest('An issue is not a duplicate of itself', 'not_self');
      }
      const original = await keyedIssue(db, workspaceId, body.duplicateOfId, viewerId);
      if (issue.triageEnteredAt) throw IN_TRIAGE();
      if (original.triageEnteredAt) throw ORIGINAL_IN_TRIAGE();
      return withIdempotency(db, request, reply, 200, async () => {
        const marked = await db.transaction((tx) => mark(tx, request, issue, original));
        await told(request, [issue, original]);
        return marked;
      });
    },
  );

  serve(
    app,
    contracts['issues.unmarkDuplicate'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await keyedIssue(db, workspaceId, issueId, currentUser(request).id);
      const { status, original } = await db.transaction((tx) => unmark(tx, request, issue));
      if (original) await told(request, [issue, original]);
      return { issue: { id: issue.id, status } };
    },
  );
}
