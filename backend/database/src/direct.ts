import type { SQL } from 'drizzle-orm';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { queueKeysPurge } from './files.ts';
import type { Executor } from './index.ts';
import {
  directConversations,
  directMessages,
  directParticipants,
  notifications,
} from './schema.ts';

/**
 * Direct messages, the parts more than the API's routes need: what happens
 * to someone's conversations when they leave a workspace, are removed from
 * it, or delete their account.
 */

/** The key two people's one 1:1 shares: both ids, sorted, so either may start it. */
export function pairKeyOf(a: string, b: string): string {
  return [a, b].sort().join(':');
}

/**
 * Close what a departure deserted: a pair at once, read-only from now and
 * its key let go, so a later 1:1 between the same two starts afresh rather
 * than reopening these words; a group once fewer than two are left in it,
 * as nobody remains to answer.
 */
export async function closeDeserted(
  tx: Executor,
  conversationIds: readonly string[],
): Promise<void> {
  if (conversationIds.length === 0) return;
  await tx
    .update(directConversations)
    .set({ closedAt: sql`coalesce(${directConversations.closedAt}, now())`, pairKey: null })
    .where(
      and(
        inArray(directConversations.id, [...conversationIds]),
        sql`(not ${directConversations.isGroup} or (
          select count(*) from ${directParticipants} p
          where p.conversation_id = ${directConversations.id} and p.left_at is null
        ) < 2)`,
      ),
    );
}

/**
 * Someone leaves one conversation: it ends for them at once, and their
 * notices of it go. Returns whether they were in it.
 */
export async function leaveConversation(
  tx: Executor,
  conversationId: string,
  userId: string,
): Promise<boolean> {
  const left = await tx
    .update(directParticipants)
    .set({ leftAt: new Date() })
    .where(
      and(
        eq(directParticipants.conversationId, conversationId),
        eq(directParticipants.userId, userId),
        isNull(directParticipants.leftAt),
      ),
    )
    .returning({ conversationId: directParticipants.conversationId });
  if (left.length === 0) return false;
  await closeDeserted(tx, [conversationId]);
  await dropNotices(tx, userId, [conversationId]);
  return true;
}

/**
 * Someone is no longer in a workspace (they left, or were removed): every
 * conversation of theirs there ends for them at once, and stays ended if
 * they come back. Their words stay for the others; each 1:1 they were in
 * turns read-only, as does a group they leave with one person in it.
 * Returns the conversations they were in.
 */
export async function leaveAllConversations(
  tx: Executor,
  workspaceId: string,
  userId: string,
): Promise<string[]> {
  const left = await tx
    .update(directParticipants)
    .set({ leftAt: new Date() })
    .where(
      and(
        eq(directParticipants.workspaceId, workspaceId),
        eq(directParticipants.userId, userId),
        isNull(directParticipants.leftAt),
      ),
    )
    .returning({ conversationId: directParticipants.conversationId });
  const ids = left.map((row) => row.conversationId);
  await closeDeserted(tx, ids);
  await dropNotices(tx, userId, ids);
  return ids;
}

/** Their notices of these conversations go: a way in to somewhere they may no longer go. */
export async function dropNotices(
  tx: Executor,
  userId: string,
  conversationIds: readonly string[],
): Promise<void> {
  if (conversationIds.length === 0) return;
  await tx
    .delete(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.kind, 'direct_message'),
        inArray(notifications.entityId, [...conversationIds]),
      ),
    );
}

/**
 * Unread notices of this conversation whose reason is gone: nothing by
 * anyone else waits unread for their holder any more (the message that
 * made one was deleted, say). A notice pointing at nothing new is noise.
 */
export async function settleNotices(tx: Executor, conversationId: string): Promise<void> {
  await tx.execute(sql`
    delete from ${notifications} n
    where n.kind = 'direct_message'
      and n.entity_id = ${conversationId}
      and n.read_at is null
      and not exists (
        select 1 from ${directMessages} m
        join ${directParticipants} p
          on p.conversation_id = m.conversation_id and p.user_id = n.user_id
        where m.conversation_id = ${conversationId}::uuid
          and m.author_id <> n.user_id
          and (p.last_read_at is null or m.created_at > p.last_read_at)
      )
  `);
}

/**
 * Queue removal of the pictures on the direct messages `where` selects,
 * before they are deleted: a cascade removes rows, never stored files.
 */
export async function queueDirectImagePurge(tx: Executor, where: SQL): Promise<number> {
  const rows = await tx
    .select({ key: directMessages.imageKey })
    .from(directMessages)
    .where(sql`${where} and ${directMessages.imageKey} is not null`);
  return queueKeysPurge(
    tx,
    rows.flatMap((row) => (row.key ? [row.key] : [])),
  );
}
