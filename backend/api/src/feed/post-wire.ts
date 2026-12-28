import {
  type Database,
  postComments,
  postPollOptions,
  postPollVotes,
  postReactions,
  postSaves,
  posts,
  users,
} from '@robis/database';
import { isUuid, noReactions, type PostReaction } from '@robis/shared';
import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Feed posts as the API shows them (Phase 2c): words, a photo by its
 * members-only route, how many comments, and who reacted how. Reactions and
 * comment counts for a page are read in two queries, not one per post.
 */

export type PostRow = typeof posts.$inferSelect;
type Reactions = Record<PostReaction, string[]>;
type Poll = { options: { id: string; label: string; voters: string[] }[] };

/** A post in this workspace, or 404: never another workspace's, never a 403. */
export async function postIn(db: Database, workspaceId: string, postId: string): Promise<PostRow> {
  if (!isUuid(postId)) throw ApiError.notFound('Post not found');
  const [row] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, postId), eq(posts.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw ApiError.notFound('Post not found');
  return row;
}

/** Each post's poll, if it has one: its answers in order, each with who chose it. */
async function pollsOf(db: Database, postIds: string[]): Promise<Map<string, Poll>> {
  const polls = new Map<string, Poll>();
  if (postIds.length === 0) return polls;
  const [options, votes] = await Promise.all([
    db
      .select()
      .from(postPollOptions)
      .where(inArray(postPollOptions.postId, postIds))
      .orderBy(asc(postPollOptions.position)),
    db
      .select({ optionId: postPollVotes.optionId, userId: postPollVotes.userId })
      .from(postPollVotes)
      .where(inArray(postPollVotes.postId, postIds))
      .orderBy(asc(postPollVotes.createdAt)),
  ]);
  const votersOf = new Map<string, string[]>();
  for (const vote of votes) {
    votersOf.set(vote.optionId, [...(votersOf.get(vote.optionId) ?? []), vote.userId]);
  }
  for (const option of options) {
    const poll = polls.get(option.postId) ?? { options: [] };
    polls.set(option.postId, {
      options: [
        ...poll.options,
        { id: option.id, label: option.label, voters: votersOf.get(option.id) ?? [] },
      ],
    });
  }
  return polls;
}

/** Each post's reactions and comment count, for a page of them. */
async function extrasOf(db: Database, postIds: string[]) {
  const reactions = new Map<string, Reactions>(postIds.map((id) => [id, noReactions()]));
  const comments = new Map<string, number>();
  if (postIds.length === 0) return { reactions, comments };
  const [reacted, counted] = await Promise.all([
    db
      .select({
        postId: postReactions.postId,
        userId: postReactions.userId,
        reaction: postReactions.reaction,
      })
      .from(postReactions)
      .where(inArray(postReactions.postId, postIds))
      .orderBy(postReactions.createdAt),
    db
      .select({ postId: postComments.postId, n: count() })
      .from(postComments)
      .where(inArray(postComments.postId, postIds))
      .groupBy(postComments.postId),
  ]);
  for (const row of reacted) {
    const mine = reactions.get(row.postId)!;
    reactions.set(row.postId, { ...mine, [row.reaction]: [...mine[row.reaction], row.userId] });
  }
  for (const row of counted) comments.set(row.postId, row.n);
  return { reactions, comments };
}

/** Which of these posts `viewer` saved: theirs alone to know. */
async function savedBy(
  db: Database,
  postIds: string[],
  viewer: string | null,
): Promise<Set<string>> {
  if (!viewer || postIds.length === 0) return new Set();
  const rows = await db
    .select({ postId: postSaves.postId })
    .from(postSaves)
    .where(and(eq(postSaves.userId, viewer), inArray(postSaves.postId, postIds)));
  return new Set(rows.map((row) => row.postId));
}

/**
 * The writers of the handover notes among these posts, by id: a note says
 * who it is from after they have left, when the workspace no longer lists
 * them. The name is read live from their account, never stored on the
 * post, so once an account is erased the note reads "Deleted user". Only
 * for handover notes, so no other post carries a name it does not need.
 */
async function handoverWriters(db: Database, rows: PostRow[]): Promise<Map<string, string>> {
  const ids = [
    ...new Set(rows.filter((row) => row.kind === 'handover').map((row) => row.authorId)),
  ];
  if (ids.length === 0) return new Map();
  const found = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, ids));
  return new Map(found.map((user) => [user.id, user.name]));
}

function wireOf(
  row: PostRow,
  reactions: Reactions,
  commentCount: number,
  poll: Poll | null,
  saved: boolean,
  authorName: string | null,
) {
  return {
    id: row.id,
    authorId: row.authorId,
    kind: row.kind,
    body: row.body,
    authorName,
    photo:
      row.photoKey && row.photoWidth && row.photoHeight
        ? {
            url: `/workspaces/${row.workspaceId}/posts/${row.id}/photo`,
            width: row.photoWidth,
            height: row.photoHeight,
          }
        : null,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    commentCount,
    reactions,
    poll,
    saved,
  };
}

/** A page of posts as the API shows them to `viewer`, in the order given. */
export async function postsWire(db: Database, rows: PostRow[], viewer: string | null = null) {
  const ids = rows.map((row) => row.id);
  const [{ reactions, comments }, polls, saved, writers] = await Promise.all([
    extrasOf(db, ids),
    pollsOf(db, ids),
    savedBy(db, ids, viewer),
    handoverWriters(db, rows),
  ]);
  return rows.map((row) =>
    wireOf(
      row,
      reactions.get(row.id) ?? noReactions(),
      comments.get(row.id) ?? 0,
      polls.get(row.id) ?? null,
      saved.has(row.id),
      row.kind === 'handover' ? (writers.get(row.authorId) ?? null) : null,
    ),
  );
}

export async function postWire(db: Database, row: PostRow) {
  const [wire] = await postsWire(db, [row]);
  return wire!;
}
