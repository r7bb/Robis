import { parseMessageMentions, resolveMessageMentions } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { memberNow } from './queries.ts';
import { notifications, users, workspaceMembers } from './schema.ts';

/**
 * Comments on documents, the parts both the API and the worker need: the
 * job that tells a document's followers and whoever a comment @mentions,
 * and who each `@handle` means.
 */

/** A comment on a document, new or with its words changed: its followers and whoever it @mentions hear. */
export const NOTIFY_DOCUMENT_COMMENT_JOB = 'notify.document_comment';
export type DocumentCommentJob = { commentId: string };

/** Someone a comment's `@handle` meant: who they are, and the name they go by now. */
export type DocumentCommentMention = { handle: string; userId: string; username: string };

/**
 * Who each comment's `@handles` mean among the workspace's members now,
 * one read for every comment given. A handle nobody here holds means
 * nobody, as on an issue; unlike an issue's, the people are not kept
 * beside the comment, so a rename since changes who a handle names.
 */
export async function documentCommentMentions(
  db: Executor,
  workspaceId: string,
  bodies: readonly string[],
): Promise<DocumentCommentMention[][]> {
  // Only names that show: not in code, a fence, an address or a link's words.
  const handles = [...new Set(bodies.flatMap((body) => parseMessageMentions(body)))];
  if (handles.length === 0) return bodies.map(() => []);

  // Only the members a handle could mean, not the whole member list.
  const members = await db
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        memberNow(),
        inArray(users.username, handles),
      ),
    );

  return bodies.map((body) =>
    resolveMessageMentions(body, members).map((member) => ({
      handle: member.username.toLowerCase(),
      userId: member.id,
      username: member.username,
    })),
  );
}

/**
 * A deleted comment's notifications go with it: they carry the first words
 * of the comment, so a comment taken down, by its author or by a moderator,
 * must not live on in anyone's inbox or a digest not yet sent. Called in the
 * transaction that deletes the comment. `entityType` is 'comment' for an
 * issue's, 'document_comment' for a document's.
 */
export async function forgetCommentNotifications(
  db: Executor,
  workspaceId: string,
  entityType: 'comment' | 'document_comment',
  commentId: string,
) {
  await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.workspaceId, workspaceId),
        eq(notifications.entityType, entityType),
        eq(notifications.entityId, commentId),
      ),
    );
}
