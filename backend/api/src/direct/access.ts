import {
  type Database,
  directConversations,
  directMessages,
  directParticipants,
  type Executor,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { isUuid, type Permission } from '@robis/shared';
import { and, eq, gte, isNull } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { ApiError } from '../errors.ts';
import { currentUser, requireMembership } from '../plugins/authz.ts';

/**
 * Who may reach a direct conversation, decided in two places only.
 *
 * `requireDirect` runs before every direct route: a person signed in with
 * a browser session, a member of the workspace, which has direct messages
 * on. `loadConversation` then finds the conversation only through the
 * caller's own current participant row. Everything that fails either
 * answers the same 404, so an agent, an admin, an outsider and someone who
 * left cannot tell a conversation they may not read from one that is not
 * there.
 */

/** The one answer for everything a caller may not reach here. */
export function notThere(): ApiError {
  return ApiError.notFound('Not found');
}

/** Whether the workspace has direct messages on. */
async function directEnabled(db: Executor, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: workspaces.directMessagesEnabled })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  return row?.on ?? false;
}

/**
 * A browser session of a person, never an agent's token or a personal
 * access token: tokens are made to hand to programs, and a program reading
 * someone's private words is what this feature must not allow.
 */
function assertPerson(request: FastifyRequest) {
  const user = currentUser(request);
  if (request.agentToken || request.personalToken || user.kind !== 'human') throw notThere();
}

/**
 * The gate in front of every direct route: a person in a browser, a member
 * with `permission`, in a workspace with direct messages on. A stranger's
 * "workspace not found" becomes the same 404 as everyone else's, so the
 * body never says which check failed.
 */
export function requireDirect(
  db: Database,
  permission: Permission,
  { whenOff = false }: { whenOff?: boolean } = {},
): preHandlerHookHandler {
  const membership = requireMembership(db, permission);
  return async function directGate(
    this: unknown,
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    assertPerson(request);
    try {
      await (
        membership as unknown as (request: FastifyRequest, reply: FastifyReply) => Promise<void>
      )(request, reply);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) throw notThere();
      throw error;
    }
    const { workspaceId } = request.params as { workspaceId: string };
    if (!whenOff && !(await directEnabled(db, workspaceId))) throw notThere();
  };
}

export type Conversation = {
  id: string;
  workspaceId: string;
  isGroup: boolean;
  closedAt: Date | null;
  lastReadAt: Date | null;
  muted: boolean;
};

/**
 * One conversation, found only through the caller's own current place in
 * it, or the 404 above.
 *
 * Three conditions, each of which would be enough alone to stop someone
 * who should not read it: the conversation is in this workspace; the
 * caller's participant row has not been left; and that row is no older
 * than the caller's membership. The last is belt and braces for "rejoining
 * does not restore access": a member who left and came back has a
 * membership newer than any conversation they had, even if the row that
 * ends their place were somehow missed.
 */
export async function loadConversation(
  db: Executor,
  workspaceId: string,
  userId: string,
  conversationId: string,
): Promise<Conversation> {
  if (!isUuid(conversationId)) throw notThere();
  const [row] = await db
    .select({
      id: directConversations.id,
      workspaceId: directConversations.workspaceId,
      isGroup: directConversations.isGroup,
      closedAt: directConversations.closedAt,
      lastReadAt: directParticipants.lastReadAt,
      muted: directParticipants.muted,
    })
    .from(directConversations)
    .innerJoin(
      directParticipants,
      and(
        eq(directParticipants.conversationId, directConversations.id),
        eq(directParticipants.userId, userId),
        isNull(directParticipants.leftAt),
      ),
    )
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, directConversations.workspaceId),
        eq(workspaceMembers.userId, userId),
        gte(directParticipants.joinedAt, workspaceMembers.createdAt),
      ),
    )
    .where(
      and(
        eq(directConversations.id, conversationId),
        eq(directConversations.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  if (!row) throw notThere();
  return row;
}

/** Words may go in: the conversation is not closed. */
export function assertOpen(conversation: Conversation) {
  if (conversation.closedAt) {
    throw ApiError.conflict('This conversation is closed to new messages', 'direct_closed');
  }
}

/**
 * A direct message, found through its conversation: the caller must be a
 * current participant there (`loadConversation`), or it is the same 404 as
 * a message that does not exist. Its author too, for whoever needs it.
 */
export async function loadDirectMessage(
  db: Executor,
  workspaceId: string,
  userId: string,
  messageId: string,
): Promise<{ id: string; authorId: string; conversation: Conversation }> {
  if (!isUuid(messageId)) throw notThere();
  const [message] = await db
    .select({
      id: directMessages.id,
      authorId: directMessages.authorId,
      conversationId: directMessages.conversationId,
    })
    .from(directMessages)
    .where(and(eq(directMessages.id, messageId), eq(directMessages.workspaceId, workspaceId)))
    .limit(1);
  if (!message) throw notThere();
  const conversation = await loadConversation(db, workspaceId, userId, message.conversationId);
  return { id: message.id, authorId: message.authorId, conversation };
}
