import {
  type Database,
  directBlocks,
  directConversations,
  type Executor,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentMembership, currentUser, requireAuth } from '../plugins/authz.ts';
import { notThere, requireDirect } from './access.ts';
import { directReadLimit, directSettingLimit } from './limits.ts';
import { announce } from './tell.ts';

/**
 * Blocking, in direct messages only: the one who blocks stops hearing from
 * someone, and that someone is never told. No new conversation either way,
 * a shared 1:1 closes (a new one would start afresh after an unblock), their
 * words in a group fold away, and nothing of theirs makes a notice.
 */

/** The people `me` blocked here, among `among` when given. */
export async function blockedBy(
  db: Executor,
  workspaceId: string,
  me: string,
  among?: readonly string[],
): Promise<Set<string>> {
  if (among?.length === 0) return new Set();
  const rows = await db
    .select({ id: directBlocks.blockedId })
    .from(directBlocks)
    .where(
      and(
        eq(directBlocks.workspaceId, workspaceId),
        eq(directBlocks.blockerId, me),
        among ? inArray(directBlocks.blockedId, [...among]) : undefined,
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/** Of `people`, those who blocked `me` here. */
export async function blockersOf(
  db: Executor,
  workspaceId: string,
  me: string,
  people: readonly string[],
): Promise<Set<string>> {
  if (people.length === 0) return new Set();
  const rows = await db
    .select({ id: directBlocks.blockerId })
    .from(directBlocks)
    .where(
      and(
        eq(directBlocks.workspaceId, workspaceId),
        eq(directBlocks.blockedId, me),
        inArray(directBlocks.blockerId, [...people]),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/**
 * Whether `me` may start a conversation with these people, as far as
 * blocks go: not with anyone they blocked (said, as it is theirs to undo),
 * and not with anyone who blocked them (the same 404 as someone not here,
 * so a block is never confirmed).
 */
export async function assertUnblocked(
  db: Executor,
  workspaceId: string,
  me: string,
  people: readonly string[],
): Promise<void> {
  if ((await blockersOf(db, workspaceId, me, people)).size > 0) throw notThere();
  if ((await blockedBy(db, workspaceId, me, people)).size > 0) {
    throw ApiError.conflict('You blocked someone here; unblock them to write', 'direct_blocked');
  }
}

/** Someone who may be blocked: a person in this workspace, not the caller. */
async function assertBlockable(db: Database, workspaceId: string, me: string, userId: string) {
  if (!isUuid(userId)) throw notThere();
  if (userId === me) throw ApiError.badRequest('You cannot block yourself', 'direct_self');
  const [row] = await db
    .select({ kind: users.kind })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .limit(1);
  if (row?.kind !== 'human') throw notThere();
}

export async function directBlockRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const settingLimit = directSettingLimit();

  serve(
    app,
    contracts['direct.blocks'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), directReadLimit()] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const blocks = await db
        .select({
          userId: directBlocks.blockedId,
          name: users.name,
          createdAt: directBlocks.createdAt,
        })
        .from(directBlocks)
        .innerJoin(users, eq(users.id, directBlocks.blockedId))
        .where(and(eq(directBlocks.workspaceId, workspaceId), eq(directBlocks.blockerId, me)))
        .orderBy(desc(directBlocks.createdAt));
      return { blocks };
    },
  );

  serve(
    app,
    contracts['direct.block'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), settingLimit] },
    async (request, { params: { userId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      await assertBlockable(db, workspaceId, me, userId);
      const closed = await db.transaction(async (tx) => {
        await tx
          .insert(directBlocks)
          .values({ workspaceId, blockerId: me, blockedId: userId })
          .onConflictDoNothing();
        // Every 1:1 the two share closes, for both: read-only, its key let
        // go. Found by who is in it rather than by its key, so no 1:1 of
        // theirs is missed however it came to be.
        return tx
          .update(directConversations)
          .set({ closedAt: sql`coalesce(${directConversations.closedAt}, now())`, pairKey: null })
          .where(
            and(
              eq(directConversations.workspaceId, workspaceId),
              eq(directConversations.isGroup, false),
              sql`exists (select 1 from direct_participants p
                where p.conversation_id = ${directConversations.id} and p.user_id = ${me})`,
              sql`exists (select 1 from direct_participants p
                where p.conversation_id = ${directConversations.id} and p.user_id = ${userId}::uuid)`,
            ),
          )
          .returning({ id: directConversations.id });
      });
      for (const { id } of closed) await announce(db, workspaceId, id);
      return undefined;
    },
  );

  serve(
    app,
    contracts['direct.unblock'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), settingLimit] },
    async (request, { params: { userId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      if (!isUuid(userId)) throw notThere();
      await db
        .delete(directBlocks)
        .where(
          and(
            eq(directBlocks.workspaceId, workspaceId),
            eq(directBlocks.blockerId, me),
            eq(directBlocks.blockedId, userId),
          ),
        );
      return undefined;
    },
  );
}
