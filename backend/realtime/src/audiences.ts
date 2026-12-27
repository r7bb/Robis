import {
  channels,
  type Database,
  directConversations,
  directParticipants,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import type { HuddlePlace } from '@robis/shared';
import { and, eq, gte, isNull } from 'drizzle-orm';

/**
 * Who a room or a direct conversation is for, as the gateway asks it before
 * passing anything on: typing in a conversation, and huddles in either.
 */

/**
 * A direct conversation's current participants, in a workspace with direct
 * messages on, while it is open to new words; none otherwise. As the API
 * decides it (`loadConversation`): a place left is no place, and one older
 * than its holder's membership neither.
 */
export async function directParticipantIds(
  db: Database,
  workspaceId: string,
  conversationId: string,
): Promise<string[]> {
  const rows = await db
    .select({ userId: directParticipants.userId })
    .from(directParticipants)
    .innerJoin(
      directConversations,
      and(
        eq(directConversations.id, directParticipants.conversationId),
        eq(directConversations.workspaceId, workspaceId),
        isNull(directConversations.closedAt),
      ),
    )
    .innerJoin(
      workspaces,
      and(eq(workspaces.id, workspaceId), eq(workspaces.directMessagesEnabled, true)),
    )
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, directParticipants.userId),
        gte(directParticipants.joinedAt, workspaceMembers.createdAt),
      ),
    )
    .where(
      and(eq(directParticipants.conversationId, conversationId), isNull(directParticipants.leftAt)),
    );
  return rows.map((row) => row.userId);
}

/** A conversation's participants if `userId` is one of them; null otherwise. */
export async function directAudience(
  db: Database,
  workspaceId: string,
  conversationId: string,
  userId: string,
): Promise<string[] | null> {
  const ids = await directParticipantIds(db, workspaceId, conversationId);
  return ids.includes(userId) ? ids : null;
}

/** Whether a room is one of this workspace's. */
async function roomInWorkspace(db: Database, workspaceId: string, roomId: string) {
  const [row] = await db
    .select({ id: channels.id })
    .from(channels)
    .where(and(eq(channels.id, roomId), eq(channels.workspaceId, workspaceId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Whether someone may be in, or see, the huddle at a place: a room of the
 * workspace, if their role may read rooms there, or a direct conversation
 * they are still in.
 */
export async function mayEnterHuddle(
  db: Database,
  who: { userId: string; workspaceId: string; readsChannels: boolean },
  place: HuddlePlace,
): Promise<boolean> {
  if (place.kind === 'room') {
    return who.readsChannels && (await roomInWorkspace(db, who.workspaceId, place.id));
  }
  return (await directAudience(db, who.workspaceId, place.id, who.userId)) !== null;
}
