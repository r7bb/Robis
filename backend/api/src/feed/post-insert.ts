import { type AuditActor, postPollOptions, posts, recordAudit, type Tx } from '@robis/database';

/**
 * A feed post written and audited in the caller's transaction (Phase 2c):
 * the one write path for a post, from the feed's own routes and from a
 * handover note left on leaving. Its poll's answers, if any, go with it.
 */
export async function insertPost(
  tx: Tx,
  actor: AuditActor,
  post: {
    workspaceId: string;
    authorId: string;
    values: Omit<typeof posts.$inferInsert, 'workspaceId' | 'authorId'>;
    /** A poll's answers, in order, made with the post or not at all. */
    pollOptions?: readonly string[];
  },
) {
  const { workspaceId, authorId, values, pollOptions = [] } = post;
  const [created] = await tx
    .insert(posts)
    .values({ ...values, workspaceId, authorId })
    .returning();
  if (pollOptions.length > 0) {
    await tx
      .insert(postPollOptions)
      .values(pollOptions.map((label, position) => ({ postId: created!.id, position, label })));
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'post',
    entityId: created!.id,
    eventType: 'post.created',
    payload: { kind: created!.kind, bytes: created!.photoBytes },
  });
  return created!;
}
