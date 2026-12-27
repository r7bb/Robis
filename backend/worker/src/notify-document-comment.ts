import {
  channelsFor,
  type Database,
  type DocumentCommentJob,
  documentCommentMentions,
  documentComments,
  documents,
  documentWatchers,
  NOTIFY_DOCUMENT_COMMENT_JOB,
  notify,
} from '@robis/database';
import { plainWords } from '@robis/shared';
import { eq } from 'drizzle-orm';
import { peopleIn } from './people-in.ts';
import type { JobHandler } from './runner.ts';

/**
 * A comment on a document, new or with its words changed: everyone it
 * @mentions hears of it as a mention, and everyone following the document
 * as a comment on a document they follow, through the same door and
 * settings as an issue's comments. Someone in both hears once, as the
 * mention, unless they turned mentions off; the writer hears nothing.
 * Each person hears of one comment once, so an edit tells only whoever it
 * newly mentions.
 */
export const notifyDocumentComment: JobHandler = async (payload, { db }: { db: Database }) => {
  const { commentId } = payload as DocumentCommentJob;
  if (!commentId) throw new Error(`${NOTIFY_DOCUMENT_COMMENT_JOB}: commentId is required`);

  const [comment] = await db
    .select({
      id: documentComments.id,
      body: documentComments.body,
      authorId: documentComments.authorId,
      workspaceId: documentComments.workspaceId,
      documentId: documentComments.documentId,
      title: documents.title,
    })
    .from(documentComments)
    .innerJoin(documents, eq(documents.id, documentComments.documentId))
    .where(eq(documentComments.id, commentId))
    .limit(1);
  // Deleted between enqueue and run: nothing to do, and retrying never helps.
  if (!comment) return;

  const [mentions = []] = await documentCommentMentions(db, comment.workspaceId, [comment.body]);
  const mentioned = await peopleIn(
    db,
    comment.workspaceId,
    mentions.map((mention) => mention.userId).filter((id) => id !== comment.authorId),
  );
  const mentionChannels = await channelsFor(db, mentioned, 'mention');
  const hearsMention = (id: string) =>
    Object.values(mentionChannels.get(id) ?? {}).some((on) => on);

  const followers = await db
    .select({ id: documentWatchers.userId })
    .from(documentWatchers)
    .where(eq(documentWatchers.documentId, comment.documentId));
  const readers = await peopleIn(
    db,
    comment.workspaceId,
    followers
      .map((follower) => follower.id)
      .filter((id) => id !== comment.authorId && !hearsMention(id)),
  );

  const base = {
    workspaceId: comment.workspaceId,
    actorId: comment.authorId,
    entityType: 'document_comment',
    entityId: comment.id,
    payload: {
      documentId: comment.documentId,
      // So the inbox and the email open the document at this comment.
      commentId: comment.id,
      title: comment.title,
      excerpt: plainWords(comment.body).slice(0, 140),
    },
  };
  await notify(
    db,
    mentioned.map((userId) => ({
      ...base,
      userId,
      kind: 'mention',
      // Keyed on the comment, so a redelivered job or an edit is a no-op.
      dedupeKey: `document_mention:${comment.id}`,
    })),
  );
  await notify(
    db,
    readers.map((userId) => ({
      ...base,
      userId,
      kind: 'document_comment',
      dedupeKey: `document_comment:${comment.id}`,
    })),
  );
};
