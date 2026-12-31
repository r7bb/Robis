import {
  directBlocks,
  directParticipants,
  type Executor,
  memberNow,
  workspaceMembers,
} from '@robis/database';
import { and, desc, eq, gte, isNotNull, isNull, ne, sql } from 'drizzle-orm';

/**
 * Read receipts in a conversation, from the read places it already keeps
 * (`direct_participants.last_read_at`), as a room's come from its own.
 *
 * Only who and when, for the others still in it: someone who left, or whose
 * place is older than their membership, is not listed; nor is anyone the
 * reader blocked or who blocked the reader, so a block stops their reads
 * reaching each other as it stops their words.
 */
export async function readersIn(
  db: Executor,
  workspaceId: string,
  conversationId: string,
  me: string,
): Promise<{ userId: string; lastReadAt: Date }[]> {
  const rows = await db
    .select({ userId: directParticipants.userId, lastReadAt: directParticipants.lastReadAt })
    .from(directParticipants)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, directParticipants.userId),
        memberNow(),
        gte(directParticipants.joinedAt, workspaceMembers.createdAt),
      ),
    )
    .where(
      and(
        eq(directParticipants.conversationId, conversationId),
        ne(directParticipants.userId, me),
        isNull(directParticipants.leftAt),
        isNotNull(directParticipants.lastReadAt),
        sql`not exists (
          select 1 from ${directBlocks} b
           where b.workspace_id = ${workspaceId}
             and ((b.blocker_id = ${me} and b.blocked_id = ${directParticipants.userId})
               or (b.blocked_id = ${me} and b.blocker_id = ${directParticipants.userId}))
        )`,
      ),
    )
    .orderBy(desc(directParticipants.lastReadAt));
  return rows.flatMap((row) =>
    row.lastReadAt ? [{ userId: row.userId, lastReadAt: row.lastReadAt }] : [],
  );
}
