import { type Database, recordAudit, spaceThreads } from '@robis/database';
import { contracts, SPACE_PINS_MAX } from '@robis/shared';
import { and, count, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, requireAuth, requireMembership } from '../plugins/authz.ts';
import { threadIn } from './wire.ts';

type Notify = (request: FastifyRequest, spaceId: string, threadId: string | null) => Promise<void>;
type Thread = { id: string; spaceId: string };
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** When the thread was pinned, and whether this call did it. */
type Pinned = { pinnedAt: Date; isNew: boolean };

/**
 * Pins a thread inside a transaction that holds its space's pin lock, so
 * two pins at once cannot pass the limit together, and a thread pinned by
 * someone else meanwhile is reported as it is rather than pinned again.
 */
async function pinUnderLock(
  tx: Transaction,
  request: FastifyRequest,
  workspaceId: string,
  thread: Thread,
): Promise<Pinned> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('space-pins'), hashtext(${thread.spaceId}))`,
  );
  const [current] = await tx
    .select({ pinnedAt: spaceThreads.pinnedAt })
    .from(spaceThreads)
    .where(eq(spaceThreads.id, thread.id));
  if (current?.pinnedAt) return { pinnedAt: current.pinnedAt, isNew: false };
  const [pinned] = await tx
    .select({ n: count() })
    .from(spaceThreads)
    .where(and(eq(spaceThreads.spaceId, thread.spaceId), isNotNull(spaceThreads.pinnedAt)));
  if ((pinned?.n ?? 0) >= SPACE_PINS_MAX) {
    throw ApiError.conflict(
      `A space holds ${SPACE_PINS_MAX} pinned threads at most; unpin one first`,
      'too_many_pins',
    );
  }
  const now = new Date();
  await tx
    .update(spaceThreads)
    .set({ pinnedAt: now })
    .where(and(eq(spaceThreads.id, thread.id), isNull(spaceThreads.pinnedAt)));
  await recordAudit(tx, auditActor(request), {
    workspaceId,
    entityType: 'space_thread',
    entityId: thread.id,
    eventType: 'space.thread_pinned',
    payload: { spaceId: thread.spaceId },
  });
  return { pinnedAt: now, isNew: true };
}

/**
 * Pinning a thread to the top of its space: for those who may take down
 * anyone's post (admins), as moderating a space is theirs. A few at most,
 * so a pin still stands out. Audited, as moderation is.
 */
export async function spacePinRoutes(
  app: FastifyInstance,
  opts: { db: Database; notify: Notify; writeLimit: preHandlerHookHandler },
) {
  const { db, notify, writeLimit } = opts;
  const moderators = [requireAuth, requireMembership(db, 'post:delete_any'), writeLimit];

  serve(
    app,
    contracts['spaces.pin'],
    { preHandler: moderators },
    async (request, { params: { threadId } }) => {
      const { workspaceId } = currentMembership(request);
      const thread = await threadIn(db, workspaceId, threadId);
      if (thread.pinnedAt) return { pinnedAt: thread.pinnedAt };
      const { pinnedAt, isNew } = await db.transaction((tx) =>
        pinUnderLock(tx, request, workspaceId, thread),
      );
      if (isNew) await notify(request, thread.spaceId, thread.id);
      return { pinnedAt };
    },
  );

  serve(
    app,
    contracts['spaces.unpin'],
    { preHandler: moderators },
    async (request, { params: { threadId } }) => {
      const { workspaceId } = currentMembership(request);
      const thread = await threadIn(db, workspaceId, threadId);
      if (!thread.pinnedAt) return undefined;
      const unpinned = await db.transaction(async (tx) => {
        // Only the call that finds it pinned unpins it, so two at once audit once.
        const rows = await tx
          .update(spaceThreads)
          .set({ pinnedAt: null })
          .where(and(eq(spaceThreads.id, thread.id), isNotNull(spaceThreads.pinnedAt)))
          .returning({ id: spaceThreads.id });
        if (rows.length === 0) return false;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_thread',
          entityId: thread.id,
          eventType: 'space.thread_unpinned',
          payload: { spaceId: thread.spaceId },
        });
        return true;
      });
      if (unpinned) await notify(request, thread.spaceId, thread.id);
      return undefined;
    },
  );
}
