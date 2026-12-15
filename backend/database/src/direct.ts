import type { SQL } from 'drizzle-orm';
import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { queueKeysPurge } from './files.ts';
import type { Executor } from './index.ts';
import {
  directBlocks,
  directConversations,
  directDownloads,
  directMessages,
  directParticipants,
  directReactions,
  directReports,
  notifications,
  workspaces,
} from './schema.ts';

/**
 * Direct messages, the parts more than the API's routes need: what happens
 * to someone's conversations when they leave a workspace, are removed from
 * it, or delete their account.
 */

/** The key two people's one 1:1 shares: both ids, sorted, so either may start it. */
export function pairKeyOf(a: string, b: string): string {
  // Lower-cased, as Postgres reads a uuid in either case as one.
  return [a.toLowerCase(), b.toLowerCase()].sort().join(':');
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

/** Messages the retention sweep removes at a time, so one pass never holds a long lock. */
const RETENTION_BATCH = 2000;
/** Days a resolved report is kept where a workspace set no retention period. */
export const RESOLVED_REPORT_KEPT_DAYS = 90;

/**
 * Remove direct messages older than their workspace's retention period,
 * queueing the pictures of those taken, then the notices left pointing at
 * nothing unread. Resolved reports go too: at the retention period if one
 * is set, else 90 days after they were resolved; open ones stay until an
 * admin resolves them. Also forgets download links past their minutes.
 * Run hourly by the worker; returns how many messages went.
 */
export async function pruneDirectMessages(
  db: Executor & { transaction: <T>(run: (tx: Executor) => Promise<T>) => Promise<T> },
): Promise<number> {
  await db.delete(directDownloads).where(lt(directDownloads.expiresAt, sql`now()`));
  await db.execute(sql`
    delete from ${directReports} r
     using ${workspaces} w
     where w.id = r.workspace_id
       and r.resolved_at is not null
       and r.resolved_at < now() - make_interval(
             days => coalesce(w.direct_retention_days, ${RESOLVED_REPORT_KEPT_DAYS}))
  `);
  let total = 0;
  for (;;) {
    const gone = await db.transaction(async (tx) => {
      // One statement picks the batch, removes it and says what it took.
      const rows = await tx
        .delete(directMessages)
        .where(
          sql`${directMessages.id} in (
            select m.id from direct_messages m
            join workspaces w on w.id = m.workspace_id
            where w.direct_retention_days is not null
              and m.created_at < now() - make_interval(days => w.direct_retention_days)
            limit ${RETENTION_BATCH}
          )`,
        )
        .returning({
          conversationId: directMessages.conversationId,
          imageKey: directMessages.imageKey,
        });
      await queueKeysPurge(
        tx,
        rows.flatMap((row) => (row.imageKey ? [row.imageKey] : [])),
      );
      for (const id of new Set(rows.map((row) => row.conversationId))) {
        await settleNotices(tx, id);
      }
      return rows.length;
    });
    total += gone;
    if (gone < RETENTION_BATCH) return total;
  }
}

/**
 * An account is being deleted: its direct messages go with it, as the
 * owner decided, pictures queued for removal. Every conversation it was in
 * ends for it (a pair closes, a group left with one person closes); its
 * reactions, blocks either way, download links and the reports about it go;
 * reports it filed stay, naming nobody. Run inside the deletion's
 * transaction, before its memberships go.
 */
export async function eraseDirect(tx: Executor, userId: string): Promise<void> {
  const mine = eq(directMessages.authorId, userId);
  await queueDirectImagePurge(tx, mine);
  const deleted = await tx
    .delete(directMessages)
    .where(mine)
    .returning({ conversationId: directMessages.conversationId });

  const left = await tx
    .update(directParticipants)
    .set({ leftAt: new Date() })
    .where(and(eq(directParticipants.userId, userId), isNull(directParticipants.leftAt)))
    .returning({ conversationId: directParticipants.conversationId });
  await closeDeserted(
    tx,
    left.map((row) => row.conversationId),
  );
  // What others had unread of theirs is gone, and so should its notice be.
  for (const id of new Set(deleted.map((row) => row.conversationId))) {
    await settleNotices(tx, id);
  }

  await tx.delete(directReactions).where(eq(directReactions.userId, userId));
  await tx
    .delete(directBlocks)
    .where(or(eq(directBlocks.blockerId, userId), eq(directBlocks.blockedId, userId)));
  await tx.delete(directDownloads).where(eq(directDownloads.userId, userId));
  await tx.delete(directReports).where(eq(directReports.reportedUserId, userId));
  // Their words copied into a report about someone else go as well.
  await tx.execute(sql`
    update ${directReports} set messages = (
      select coalesce(jsonb_agg(t.copy order by t.n), '[]'::jsonb)
      from jsonb_array_elements(${directReports.messages}) with ordinality as t(copy, n)
      where t.copy->>'authorId' is distinct from ${userId}
    )
    where ${directReports.messages} @> jsonb_build_array(jsonb_build_object('authorId', ${userId}::text))
  `);
  await tx
    .update(directReports)
    .set({ reporterId: null })
    .where(eq(directReports.reporterId, userId));
}
