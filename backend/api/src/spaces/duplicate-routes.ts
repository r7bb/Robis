import {
  type Database,
  enqueue,
  NOTIFY_SPACE_DUPLICATE_JOB,
  recordAudit,
  type SpaceDuplicateJob,
  spaceThreads,
} from '@robis/database';
import { can, contracts, type Role } from '@robis/shared';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { threadIn } from './wire.ts';

type Notify = (request: FastifyRequest, spaceId: string, threadId: string | null) => Promise<void>;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Whoever started a thread, or an admin, says whether it was asked before. */
function assertMayMark(thread: { authorId: string }, userId: string, role: Role): void {
  if (thread.authorId !== userId && !can(role, 'post:delete_any')) throw ApiError.forbidden();
}

/** A thread's duplicate mark as it stands now, read inside the lock. */
async function markOf(tx: Transaction, threadId: string) {
  const [row] = await tx
    .select({ duplicateOfId: spaceThreads.duplicateOfId, title: spaceThreads.title })
    .from(spaceThreads)
    .where(eq(spaceThreads.id, threadId))
    .limit(1);
  if (!row) throw ApiError.notFound('Thread not found');
  return row;
}

/**
 * Marking a thread as a duplicate of the one that asked first: it points
 * there, takes no new replies and no longer waits as unanswered. Marks are
 * kept one step deep: the first thread is never itself a duplicate, and
 * threads that pointed at this one now point at the first. A lock across
 * the workspace's marks keeps two threads from pointing at each other.
 * What a duplicate already holds stays usable, as in an archived space:
 * reactions, marking an answer, editing or taking down replies.
 */
export async function spaceDuplicateRoutes(
  app: FastifyInstance,
  opts: { db: Database; notify: Notify; writeLimit: preHandlerHookHandler },
) {
  const { db, notify, writeLimit } = opts;

  serve(
    app,
    contracts['spaces.markDuplicate'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), writeLimit] },
    async (request, { params: { threadId }, body }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const thread = await threadIn(db, workspaceId, threadId);
      assertMayMark(thread, user.id, role);
      if (body.of === thread.id) {
        throw ApiError.badRequest('A thread cannot be a duplicate of itself', 'self_duplicate');
      }
      const first = await threadIn(db, workspaceId, body.of);
      const changed = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext('space-duplicates'), hashtext(${workspaceId}))`,
        );
        const [current, target] = await Promise.all([markOf(tx, thread.id), markOf(tx, first.id)]);
        if (target.duplicateOfId) {
          throw ApiError.conflict(
            'That thread was itself asked before; mark this one as a duplicate of the first',
            'duplicate_chain',
          );
        }
        if (current.duplicateOfId === first.id) return null;
        await tx
          .update(spaceThreads)
          .set({ duplicateOfId: first.id })
          .where(eq(spaceThreads.id, thread.id));
        // Kept one step deep: whatever pointed here now points at the first.
        // They already said they were this question, so they follow it there.
        const moved = await tx
          .update(spaceThreads)
          .set({ duplicateOfId: first.id })
          .where(
            and(
              eq(spaceThreads.workspaceId, workspaceId),
              eq(spaceThreads.duplicateOfId, thread.id),
            ),
          )
          .returning({ id: spaceThreads.id, spaceId: spaceThreads.spaceId });
        for (const marked of [{ id: thread.id, spaceId: thread.spaceId }, ...moved]) {
          await recordAudit(tx, auditActor(request), {
            workspaceId,
            entityType: 'space_thread',
            entityId: marked.id,
            eventType: 'space.thread_marked_duplicate',
            payload: { spaceId: marked.spaceId, duplicateOfId: first.id },
          });
          // Whoever asked hears, unless they marked it themselves; the worker checks.
          const job: SpaceDuplicateJob = { threadId: marked.id, actorId: user.id };
          await enqueue(tx, NOTIFY_SPACE_DUPLICATE_JOB, job);
        }
        return moved;
      });
      if (changed) {
        await notify(request, thread.spaceId, thread.id);
        for (const marked of changed) await notify(request, marked.spaceId, marked.id);
      }
      return { duplicateOf: { id: first.id, title: first.title } };
    },
  );

  serve(
    app,
    contracts['spaces.unmarkDuplicate'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), writeLimit] },
    async (request, { params: { threadId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const thread = await threadIn(db, workspaceId, threadId);
      assertMayMark(thread, user.id, role);
      const unmarked = await db.transaction(async (tx) => {
        // Only the call that finds it marked unmarks it, so two at once audit once.
        const rows = await tx
          .update(spaceThreads)
          .set({ duplicateOfId: null })
          .where(and(eq(spaceThreads.id, thread.id), isNotNull(spaceThreads.duplicateOfId)))
          .returning({ id: spaceThreads.id });
        if (rows.length === 0) return false;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_thread',
          entityId: thread.id,
          eventType: 'space.thread_unmarked_duplicate',
          payload: { spaceId: thread.spaceId },
        });
        return true;
      });
      if (unmarked) await notify(request, thread.spaceId, thread.id);
      return undefined;
    },
  );
}
