import {
  channelsFor,
  type Database,
  memberNow,
  NOTIFY_SPACE_JOB,
  notify,
  type SpaceJob,
  spaceReplies,
  spaceThreadFollows,
  spaceThreads,
  users,
  workspaceMembers,
} from '@robis/database';
import { parseMentions, resolveMentions } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { JobHandler } from './runner.ts';

/** How much of a reply a notification quotes. */
const EXCERPT_LENGTH = 140;

type Reply = {
  id: string;
  body: string;
  authorId: string;
  parentId: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  workspaceId: string;
  threadId: string;
  threadTitle: string;
  threadAuthorId: string;
  solvedReplyId: string | null;
};

async function replyOf(db: Database, replyId: string): Promise<Reply | null> {
  const [row] = await db
    .select({
      id: spaceReplies.id,
      body: spaceReplies.body,
      authorId: spaceReplies.authorId,
      parentId: spaceReplies.parentId,
      deletedAt: spaceReplies.deletedAt,
      createdAt: spaceReplies.createdAt,
      workspaceId: spaceReplies.workspaceId,
      threadId: spaceThreads.id,
      threadTitle: spaceThreads.title,
      threadAuthorId: spaceThreads.authorId,
      solvedReplyId: spaceThreads.solvedReplyId,
    })
    .from(spaceReplies)
    .innerJoin(spaceThreads, eq(spaceThreads.id, spaceReplies.threadId))
    .where(eq(spaceReplies.id, replyId))
    .limit(1);
  return row ?? null;
}

/** Of these, the people (not agents) still in the workspace, without whoever did it. */
export async function peopleToTell(
  db: Database,
  workspaceId: string,
  userIds: readonly string[],
  actorId: string,
) {
  const asked = [...new Set(userIds)].filter((id) => id !== actorId);
  if (asked.length === 0) return [];
  const rows = await db
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, asked),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  return rows.map((row) => row.id);
}

async function parentAuthor(db: Database, parentId: string | null): Promise<string[]> {
  if (!parentId) return [];
  const [row] = await db
    .select({ authorId: spaceReplies.authorId, deletedAt: spaceReplies.deletedAt })
    .from(spaceReplies)
    .where(eq(spaceReplies.id, parentId))
    .limit(1);
  return row && !row.deletedAt ? [row.authorId] : [];
}

/**
 * The people an @username in a reply means: members of the workspace, not
 * agents, never its writer. Whoever turned mention notices off is left out,
 * so they still hear of a reply to their own question or reply.
 */
async function mentionedIn(db: Database, reply: Reply, actorId: string): Promise<string[]> {
  // The first few named, so one reply cannot page the whole workspace.
  const handles = parseMentions(reply.body);
  if (handles.length === 0) return [];
  const members = await db
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, reply.workspaceId),
        inArray(users.username, handles),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  const named = resolveMentions(reply.body, members)
    .map((member) => member.id)
    .filter((id) => id !== actorId);
  const channels = await channelsFor(db, named, 'mention');
  return named.filter((id) => Object.values(channels.get(id) ?? {}).some((on) => on));
}

/** Who hears of this, and as what; nothing when the news is stale. */
async function recipients(db: Database, job: SpaceJob, reply: Reply) {
  if (job.event === 'answer') {
    // Unmarked, or another reply marked, before this ran: say nothing.
    if (reply.solvedReplyId !== reply.id) return null;
    return { kind: 'space_answer' as const, userIds: [reply.authorId] };
  }
  // An edit tells only whoever it newly names; everyone else heard when it was new.
  if (job.edit) return { kind: 'space_reply' as const, userIds: [] };
  const [parent, choices] = await Promise.all([
    parentAuthor(db, reply.parentId),
    db
      .select({
        userId: spaceThreadFollows.userId,
        following: spaceThreadFollows.following,
        since: spaceThreadFollows.createdAt,
      })
      .from(spaceThreadFollows)
      .where(eq(spaceThreadFollows.threadId, reply.threadId)),
  ]);
  // Whoever asked follows without choosing; unfollowing is the one way out.
  const askerLeft = choices.some((row) => row.userId === reply.threadAuthorId && !row.following);
  // Only who followed before the reply: a late job tells no one of older news.
  const followers = choices
    .filter((row) => row.following && row.since <= reply.createdAt)
    .map((row) => row.userId);
  return {
    kind: 'space_reply' as const,
    // Someone answering your reply tells you even unfollowed, as a mention would.
    userIds: [...(askerLeft ? [] : [reply.threadAuthorId]), ...parent, ...followers],
  };
}

/**
 * Tell people what happened in a space. Each reply tells each person once,
 * as a mention if it names them and as a reply otherwise, and a reply
 * marked as the answer tells its author once ever, however many times it
 * is unmarked and marked again.
 */
export const notifySpace: JobHandler = async (payload, { db }: { db: Database }) => {
  const job = (payload ?? {}) as Partial<SpaceJob>;
  if (!job.replyId || !job.actorId || (job.event !== 'reply' && job.event !== 'answer')) {
    throw new Error(`${NOTIFY_SPACE_JOB}: replyId, event and actorId are required`);
  }
  const full = job as SpaceJob;
  const reply = await replyOf(db, full.replyId);
  if (!reply || reply.deletedAt) return;
  const who = await recipients(db, full, reply);
  if (!who) return;
  // Someone a reply names hears once, as the mention, not as a reply too.
  const mentioned = full.event === 'reply' ? await mentionedIn(db, reply, full.actorId) : [];
  const people = (await peopleToTell(db, reply.workspaceId, who.userIds, full.actorId)).filter(
    (id) => !mentioned.includes(id),
  );
  const about = {
    threadId: reply.threadId,
    replyId: reply.id,
    title: reply.threadTitle,
    excerpt: reply.body.slice(0, EXCERPT_LENGTH),
  };
  const base = {
    workspaceId: reply.workspaceId,
    actorId: full.actorId,
    entityType: 'space_reply',
    entityId: reply.id,
  };
  await notify(
    db,
    mentioned.map((userId) => ({
      ...base,
      userId,
      kind: 'mention',
      // Keyed on the reply, so a redelivered job is a no-op.
      dedupeKey: `mention:space_reply:${reply.id}`,
      payload: about,
    })),
  );
  await notify(
    db,
    people.map((userId) => ({
      ...base,
      userId,
      kind: who.kind,
      dedupeKey: `${who.kind}:${reply.id}`,
      payload:
        who.kind === 'space_reply'
          ? about
          : { threadId: reply.threadId, replyId: reply.id, title: reply.threadTitle },
    })),
  );
};
