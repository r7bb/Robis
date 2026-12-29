import { and, isNull, lte, type SQL, sql } from 'drizzle-orm';
import { publishEvent } from './events.ts';
import { queueKeysPurge } from './files.ts';
import type { Database, Executor } from './index.ts';
import { stories, storyReactions, storyReplies, workspaces } from './schema.ts';

/** How long a story is seen for (B2). */
export const STORY_TTL_MS = 24 * 60 * 60 * 1000;

/** The job that deletes stories past their 24 hours, with their files. */
export const STORY_EXPIRY_JOB = 'stories.expire';

/** How often that job runs. A story is hidden at its hour regardless. */
export const STORY_EXPIRY_INTERVAL_MS = 10 * 60 * 1000;

/** Stories deleted per pass, so one pass never holds a long transaction. */
const EXPIRY_BATCH = 500;

/**
 * Queue removal of the files behind the stories `where` selects.
 *
 * Like `queueAttachmentPurge`: call it in the transaction that deletes the
 * stories or their parent, before the delete, so a rolled-back delete
 * queues nothing and a committed one cannot forget its files.
 */
export async function queueStoryPurge(tx: Executor, where: SQL): Promise<number> {
  const rows = await tx
    .select({ key: stories.storageKey })
    .from(stories)
    .where(sql`${where} and ${stories.storageKey} is not null`);
  return queueKeysPurge(
    tx,
    rows.flatMap((row) => (row.key ? [row.key] : [])),
  );
}

/**
 * Delete the stories `where` selects, with their files queued for removal
 * in the same transaction: for a person who leaves a workspace, is removed
 * from it, or deletes their account, whose stories go with them.
 */
export async function deleteStories(tx: Executor, where: SQL): Promise<number> {
  await queueStoryPurge(tx, where);
  const deleted = await tx.delete(stories).where(where).returning({ id: stories.id });
  return deleted.length;
}

/**
 * Delete stories whose 24 hours are up, and queue their files (B2).
 *
 * One transaction per batch: the rows go, the purge job for their files is
 * queued, and each workspace's bars are told to re-read, together or not
 * at all. Safe to run twice, as the queue may: a second pass finds nothing.
 * Judged by the database's clock, the one every read uses, so a worker
 * whose clock runs ahead never deletes a story the API still shows.
 * Returns how many stories went.
 */
export async function expireStories(db: Database): Promise<number> {
  // A highlight keeps the picture, not the conversation: replies and
  // reactions go at the end of the day whatever happens to the story.
  const spent = db
    .select({ id: stories.id })
    .from(stories)
    .where(lte(stories.expiresAt, sql`now()`));
  await db.delete(storyReplies).where(sql`${storyReplies.storyId} in ${spent}`);
  await db.delete(storyReactions).where(sql`${storyReactions.storyId} in ${spent}`);
  let total = 0;
  for (;;) {
    const gone = await db.transaction(async (tx) => {
      // A story past its day goes, unless its author keeps it as a highlight.
      const due = tx
        .select({ id: stories.id })
        .from(stories)
        .where(and(lte(stories.expiresAt, sql`now()`), isNull(stories.highlightedAt)))
        .limit(EXPIRY_BATCH);
      const deleted = await tx
        .delete(stories)
        .where(sql`${stories.id} in ${due}`)
        .returning({ workspaceId: stories.workspaceId, storageKey: stories.storageKey });

      await queueKeysPurge(
        tx,
        deleted.flatMap((row) => (row.storageKey ? [row.storageKey] : [])),
      );
      for (const workspaceId of new Set(deleted.map((row) => row.workspaceId))) {
        await publishEvent(tx, {
          type: 'story.changed',
          workspaceId,
          storyId: null,
          actorId: null,
        });
      }
      return deleted.length;
    });
    total += gone;
    if (gone < EXPIRY_BATCH) return total;
  }
}

/**
 * Whether a workspace's Social extras pack (X6) is on, in a select from
 * `workspaces`: only a stored `false` is off; null, as every workspace made
 * before the pack has, is "as before". Mirrors `socialExtrasOn`.
 */
export const socialExtrasOnSql = sql<boolean>`${workspaces.socialExtras} is not false`;

/**
 * Whether a workspace has stories now, in a select from `workspaces`: its
 * own switch on, and the Social extras pack they belong to not off.
 */
export const storiesOnSql = sql<boolean>`(${workspaces.storiesEnabled} and ${socialExtrasOnSql})`;
