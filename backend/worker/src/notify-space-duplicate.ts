import {
  type Database,
  NOTIFY_SPACE_DUPLICATE_JOB,
  notify,
  type SpaceDuplicateJob,
  spaceThreads,
} from '@robis/database';
import { eq } from 'drizzle-orm';
import { peopleToTell } from './notify-spaces.ts';
import type { JobHandler } from './runner.ts';

async function threadOf(db: Database, threadId: string) {
  const [row] = await db
    .select({
      id: spaceThreads.id,
      title: spaceThreads.title,
      authorId: spaceThreads.authorId,
      workspaceId: spaceThreads.workspaceId,
      duplicateOfId: spaceThreads.duplicateOfId,
    })
    .from(spaceThreads)
    .where(eq(spaceThreads.id, threadId))
    .limit(1);
  return row ?? null;
}

/**
 * Tell whoever asked a question that someone else marked it as asked
 * before, and where it was first asked. Said as the mark stands when this
 * runs: unmarked by then, nothing; moved to another first thread, that
 * one. Each first thread tells the asker once, however often it is marked.
 */
export const notifySpaceDuplicate: JobHandler = async (payload, { db }: { db: Database }) => {
  const job = (payload ?? {}) as Partial<SpaceDuplicateJob>;
  if (!job.threadId || !job.actorId) {
    throw new Error(`${NOTIFY_SPACE_DUPLICATE_JOB}: threadId and actorId are required`);
  }
  const thread = await threadOf(db, job.threadId);
  if (!thread?.duplicateOfId) return;
  const first = await threadOf(db, thread.duplicateOfId);
  // The first thread is always in the same workspace; never name one that is not.
  if (!first || first.workspaceId !== thread.workspaceId) return;
  const people = await peopleToTell(db, thread.workspaceId, [thread.authorId], job.actorId);
  await notify(
    db,
    people.map((userId) => ({
      workspaceId: thread.workspaceId,
      userId,
      actorId: job.actorId!,
      kind: 'space_duplicate',
      entityType: 'space_thread',
      entityId: thread.id,
      dedupeKey: `space_duplicate:${thread.id}:${first.id}`,
      payload: { threadId: thread.id, title: thread.title, body: first.title },
    })),
  );
};
