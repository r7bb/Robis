import { parseMentions, resolveMentions } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { users, workspaceMembers } from './schema.ts';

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
  const handles = [...new Set(bodies.flatMap((body) => parseMentions(body)))];
  if (handles.length === 0) return bodies.map(() => []);

  // Only the members a handle could mean, not the whole member list.
  const members = await db
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), inArray(users.username, handles)));

  return bodies.map((body) =>
    resolveMentions(body, members).map((member) => ({
      handle: member.username.toLowerCase(),
      userId: member.id,
      username: member.username,
    })),
  );
}
