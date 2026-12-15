import {
  type Database,
  directBlocks,
  directConversations,
  directMessages,
  directParticipants,
  directReactions,
  users,
  workspaceMembers,
} from '@robis/database';
import { MESSAGE_REACTIONS, UNREAD_SHOWN_MAX } from '@robis/shared';
import { and, count, desc, eq, gte, inArray, isNull, ne, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { ReactionSummary } from '../routes/chat-reads.ts';
import { excerptOf, quoteOf, type ReplyQuote } from '../routes/message-replies.ts';
import { blockedBy } from './blocks.ts';

/**
 * Direct conversations and messages as their participants see them. Every
 * read here is keyed by the caller's own participant rows or by ids
 * already through `loadConversation`; none takes a workspace alone.
 */

/** The most conversations the list holds: the latest, which is what anyone scrolls to. */
const CONVERSATIONS_LISTED = 200;

/** A picture in a direct message: served by a participants-only route, never a storage key. */
function directImageOf(
  workspaceId: string,
  messageId: string,
  key: string | null,
  width: number | null,
  height: number | null,
) {
  if (!key || width === null || height === null) return null;
  return { url: `/workspaces/${workspaceId}/direct-messages/${messageId}/image`, width, height };
}

/** A stored direct message as the API shows it, without its storage columns. */
export function directMessageWire(row: typeof directMessages.$inferSelect) {
  return {
    id: row.id,
    conversationId: row.conversationId,
    body: row.body,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    pinnedAt: row.pinnedAt,
    authorId: row.authorId,
    image: directImageOf(row.workspaceId, row.id, row.imageKey, row.imageWidth, row.imageHeight),
  };
}

type ConversationRow = {
  id: string;
  isGroup: boolean;
  closedAt: Date | null;
  lastMessageAt: Date;
  createdAt: Date;
  muted: boolean;
};

/** Everyone in these conversations but `me`, by conversation, those still in first. */
async function othersIn(db: Database, conversationIds: readonly string[], me: string) {
  const result = new Map<string, { id: string; name: string; left: boolean }[]>();
  if (conversationIds.length === 0) return result;
  const rows = await db
    .select({
      conversationId: directParticipants.conversationId,
      id: users.id,
      name: users.name,
      leftAt: directParticipants.leftAt,
    })
    .from(directParticipants)
    .innerJoin(users, eq(users.id, directParticipants.userId))
    .where(
      and(
        inArray(directParticipants.conversationId, [...conversationIds]),
        ne(directParticipants.userId, me),
      ),
    )
    .orderBy(directParticipants.leftAt, users.name);
  for (const row of rows) {
    const list = result.get(row.conversationId) ?? [];
    list.push({ id: row.id, name: row.name, left: row.leftAt !== null });
    result.set(row.conversationId, list);
  }
  return result;
}

/** Messages by others since `me` last read each conversation, at most 99 each; none by anyone they blocked. */
export async function unreadIn(db: Database, conversationIds: readonly string[], me: string) {
  if (conversationIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({
      conversationId: directMessages.conversationId,
      unread: sql<number>`least(count(*), ${UNREAD_SHOWN_MAX})::int`,
    })
    .from(directMessages)
    .innerJoin(
      directParticipants,
      and(
        eq(directParticipants.conversationId, directMessages.conversationId),
        eq(directParticipants.userId, me),
      ),
    )
    .where(
      and(
        inArray(directMessages.conversationId, [...conversationIds]),
        ne(directMessages.authorId, me),
        sql`(${directParticipants.lastReadAt} is null or ${directMessages.createdAt} > ${directParticipants.lastReadAt})`,
        // Someone you blocked waits for nobody: their words fold, uncounted.
        sql`not exists (
          select 1 from ${directBlocks} b
          where b.workspace_id = ${directMessages.workspaceId}
            and b.blocker_id = ${me}
            and b.blocked_id = ${directMessages.authorId}
        )`,
      ),
    )
    .groupBy(directMessages.conversationId);
  return new Map(rows.map((row) => [row.conversationId, row.unread]));
}

/** These conversations, each with its people and what waits unread for `me`. */
export async function conversationsWire(
  db: Database,
  rows: readonly ConversationRow[],
  me: string,
) {
  const ids = rows.map((row) => row.id);
  const [people, unread] = await Promise.all([othersIn(db, ids, me), unreadIn(db, ids, me)]);
  return rows.map((row) => ({
    id: row.id,
    isGroup: row.isGroup,
    people: people.get(row.id) ?? [],
    readOnly: row.closedAt !== null,
    muted: row.muted,
    unread: unread.get(row.id) ?? 0,
    lastMessageAt: row.lastMessageAt,
    createdAt: row.createdAt,
  }));
}

/**
 * The conversations `me` is in now in this workspace, latest first: their
 * own current participant rows, no older than their membership.
 */
export async function myConversations(
  db: Database,
  workspaceId: string,
  me: string,
  only?: string,
  limit = CONVERSATIONS_LISTED,
): Promise<ConversationRow[]> {
  return db
    .select({
      id: directConversations.id,
      isGroup: directConversations.isGroup,
      closedAt: directConversations.closedAt,
      lastMessageAt: directConversations.lastMessageAt,
      createdAt: directConversations.createdAt,
      muted: directParticipants.muted,
    })
    .from(directParticipants)
    .innerJoin(directConversations, eq(directConversations.id, directParticipants.conversationId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, directParticipants.workspaceId),
        eq(workspaceMembers.userId, me),
        gte(directParticipants.joinedAt, workspaceMembers.createdAt),
      ),
    )
    .where(
      and(
        eq(directParticipants.userId, me),
        eq(directParticipants.workspaceId, workspaceId),
        eq(directConversations.workspaceId, workspaceId),
        isNull(directParticipants.leftAt),
        only ? eq(directConversations.id, only) : undefined,
      ),
    )
    .orderBy(desc(directConversations.lastMessageAt), desc(directConversations.id))
    .limit(limit);
}

/** The quotes for these answered messages, in this one conversation; any gone are left out. */
export async function directReplyQuotes(
  db: Database,
  conversationId: string,
  ids: readonly (string | null)[],
): Promise<Map<string, ReplyQuote>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({
      id: directMessages.id,
      body: directMessages.body,
      imageKey: directMessages.imageKey,
      authorName: users.name,
    })
    .from(directMessages)
    .innerJoin(users, eq(users.id, directMessages.authorId))
    .where(
      and(inArray(directMessages.id, wanted), eq(directMessages.conversationId, conversationId)),
    );
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        authorName: row.authorName,
        excerpt: excerptOf(row.body),
        picture: row.imageKey !== null,
      },
    ]),
  );
}

/** Each direct message's reactions, in the fixed order, `mine` for this person. */
async function directReactionsFor(
  db: Database,
  messageIds: readonly string[],
  me: string,
): Promise<Map<string, ReactionSummary[]>> {
  const result = new Map<string, ReactionSummary[]>(messageIds.map((id) => [id, []]));
  if (messageIds.length === 0) return result;
  const rows = await db
    .select({
      messageId: directReactions.messageId,
      reaction: directReactions.reaction,
      count: count(),
      mine: sql<boolean>`bool_or(${directReactions.userId} = ${me})`,
    })
    .from(directReactions)
    .where(inArray(directReactions.messageId, [...messageIds]))
    .groupBy(directReactions.messageId, directReactions.reaction);
  for (const row of rows) result.get(row.messageId)?.push({ ...row, mine: Boolean(row.mine) });
  for (const list of result.values()) {
    list.sort(
      (a, b) => MESSAGE_REACTIONS.indexOf(a.reaction) - MESSAGE_REACTIONS.indexOf(b.reaction),
    );
  }
  return result;
}

/** One message's reactions, as a react or unreact answers. */
export async function directReactionsOf(db: Database, messageId: string, me: string) {
  return (await directReactionsFor(db, [messageId], me)).get(messageId) ?? [];
}

const pinner = alias(users, 'pinner');

/**
 * Messages of one conversation, as its participants read them: author,
 * picture, reply quote and reactions. `where` narrows within the
 * conversation, never beyond it.
 */
export async function readDirectMessages(
  db: Database,
  input: {
    workspaceId: string;
    conversationId: string;
    me: string;
    where?: SQL;
    orderBy: SQL[];
    limit: number;
  },
) {
  const rows = await db
    .select({
      id: directMessages.id,
      conversationId: directMessages.conversationId,
      body: directMessages.body,
      createdAt: directMessages.createdAt,
      editedAt: directMessages.editedAt,
      pinnedAt: directMessages.pinnedAt,
      pinnedByName: pinner.name,
      authorId: directMessages.authorId,
      authorName: users.name,
      imageKey: directMessages.imageKey,
      imageWidth: directMessages.imageWidth,
      imageHeight: directMessages.imageHeight,
      replyToId: directMessages.replyToId,
    })
    .from(directMessages)
    .innerJoin(users, eq(users.id, directMessages.authorId))
    .leftJoin(pinner, eq(pinner.id, directMessages.pinnedBy))
    .where(and(eq(directMessages.conversationId, input.conversationId), input.where))
    .orderBy(...input.orderBy)
    .limit(input.limit);
  const ids = rows.map((row) => row.id);
  const [quotes, reactions, blocked] = await Promise.all([
    directReplyQuotes(
      db,
      input.conversationId,
      rows.map((row) => row.replyToId),
    ),
    directReactionsFor(db, ids, input.me),
    blockedBy(db, input.workspaceId, input.me, [...new Set(rows.map((row) => row.authorId))]),
  ]);
  return rows.map(({ imageKey, imageWidth, imageHeight, replyToId, ...row }) => ({
    ...row,
    image: directImageOf(input.workspaceId, row.id, imageKey, imageWidth, imageHeight),
    replyTo: quoteOf(quotes, replyToId),
    reactions: reactions.get(row.id) ?? [],
    fromBlocked: blocked.has(row.authorId),
  }));
}

/** One message of a conversation as its participants read it, or null. */
export async function readDirectMessage(
  db: Database,
  input: { workspaceId: string; conversationId: string; me: string; messageId: string },
) {
  const [message] = await readDirectMessages(db, {
    ...input,
    where: eq(directMessages.id, input.messageId),
    orderBy: [desc(directMessages.createdAt)],
    limit: 1,
  });
  return message ?? null;
}
