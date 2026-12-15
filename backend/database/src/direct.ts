import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { directConversations, directParticipants, notifications } from './schema.ts';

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
 * Close these pairs: read-only from now, and their key let go, so a later
 * 1:1 between the same two starts a new conversation rather than reopening
 * this one's words.
 */
export async function closePairs(tx: Executor, conversationIds: readonly string[]): Promise<void> {
  if (conversationIds.length === 0) return;
  await tx
    .update(directConversations)
    .set({ closedAt: sql`coalesce(${directConversations.closedAt}, now())`, pairKey: null })
    .where(
      and(
        inArray(directConversations.id, [...conversationIds]),
        eq(directConversations.isGroup, false),
      ),
    );
}

/**
 * Someone is no longer in a workspace (they left, or were removed): every
 * conversation of theirs there ends for them at once, and stays ended if
 * they come back. Their words stay for the others; each 1:1 they were in
 * turns read-only. Returns the conversations they were in.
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
  await closePairs(tx, ids);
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
