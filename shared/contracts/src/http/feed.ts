import { z } from 'zod';
import {
  CHECK_IN_MAX_LENGTH,
  POLL_OPTION_MAX_LENGTH,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POST_COMMENT_MAX_LENGTH,
  POST_MAX_LENGTH,
  POST_REACTIONS,
  SPACE_THREAD_KINDS,
} from '../limits.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The feed (Phase 2c): the workspace's posts and the pictures from its
 * rooms, newest first, a page at a time, ending where you last caught up.
 * Inside the workspace only: a non-member gets 404, like everywhere else.
 */

const postParams = workspaceParams.extend({ postId: z.string() });
const personParams = workspaceParams.extend({ userId: z.string() });

const FEED_SCOPES = ['everyone', 'following', 'saved'] as const;
export const reaction = z.enum(POST_REACTIONS);

const image = z.object({ url: z.string(), width: z.number().int(), height: z.number().int() });

/** Who reacted, by id, for each reaction: shown as faces, never as a total. */
export const reactions = z.object(
  Object.fromEntries(POST_REACTIONS.map((name) => [name, z.array(uuid)])) as Record<
    (typeof POST_REACTIONS)[number],
    z.ZodArray<typeof uuid>
  >,
);

const post = z.object({
  id: uuid,
  authorId: uuid,
  kind: z.enum(['text', 'photo', 'checkin', 'handover']),
  body: z.string(),
  /**
   * A handover note's writer by name, so the note still says who it is from
   * once they have left the workspace; read live from their account (so
   * "Deleted user" once it is erased), not stored. Null for every other post.
   */
  authorName: z.string().nullable().default(null),
  photo: image.nullable(),
  createdAt: timestamp,
  editedAt: timestamp.nullable(),
  commentCount: z.number().int(),
  reactions,
  /** Saved for later by whoever is asking; nobody else's saves are ever shown. */
  saved: z.boolean().default(false),
  /** Its poll, if it asks one: each answer, in order, with who chose it. */
  poll: z
    .object({
      options: z.array(z.object({ id: uuid, label: z.string(), voters: z.array(uuid) })),
    })
    .nullable()
    .default(null),
});

/** A poll's answers as written: two to four, trimmed, none blank, none twice. */
const pollInput = z.object({
  options: z
    .array(z.string().trim().min(1).max(POLL_OPTION_MAX_LENGTH))
    .min(POLL_OPTIONS_MIN)
    .max(POLL_OPTIONS_MAX)
    .refine(
      (options) => new Set(options.map((o) => o.toLowerCase())).size === options.length,
      'Each answer once',
    ),
});

/** A picture from a room, linking back to its message there. */
const picture = z.object({
  messageId: uuid,
  channelId: uuid,
  authorId: uuid,
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  createdAt: timestamp,
});

/** A new thread in a space you follow, on the Following feed only. */
const thread = z.object({
  id: uuid,
  spaceId: uuid,
  spaceName: z.string(),
  kind: z.enum(SPACE_THREAD_KINDS),
  title: z.string(),
  authorId: uuid,
  createdAt: timestamp,
});

const feedItem = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('post'), post }),
  z.object({ kind: z.literal('picture'), picture }),
  z.object({ kind: z.literal('thread'), thread }),
]);

const comment = z.object({
  id: uuid,
  postId: uuid,
  authorId: uuid,
  body: z.string(),
  createdAt: timestamp,
});

const words = (max: number) => z.string().trim().min(1, 'Write something first').max(max);

export const feedContracts = {
  'feed.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/feed',
    summary:
      'The feed, newest first: posts and pictures from rooms, a page at a time; `seenAt` is where you last caught up.',
    params: workspaceParams,
    query: z.object({
      before: z.string().max(80).optional(),
      /** Everyone, less anyone you muted; or only the people you follow, and you. */
      scope: z.enum(FEED_SCOPES).default('everyone'),
    }),
    response: z.object({
      items: z.array(feedItem),
      seenAt: timestamp.nullable(),
      nextCursor: z.string().nullable(),
      /** Whether you have checked in this week (Monday to Sunday, UTC): yours alone to know. */
      checkedInThisWeek: z.boolean().default(false),
    }),
  }),
  'posts.checkIn': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/check-in',
    summary:
      "Answer this week's check-in: a post the team sees, and your profile's Working on line here.",
    params: workspaceParams,
    body: z.object({ body: words(CHECK_IN_MAX_LENGTH) }),
    status: 201,
    response: z.object({ post }),
  }),
  'feed.seen': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/feed/seen',
    summary: 'Mark the feed caught up to now, for you.',
    params: workspaceParams,
    response: z.object({ seenAt: timestamp }),
  }),
  'feed.news': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/feed/news',
    summary:
      'Whether the feed has something new for you since you last caught up: a post or a picture from a room by someone else you have not muted.',
    params: workspaceParams,
    response: z.object({ news: z.boolean() }),
  }),
  'posts.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/posts',
    summary: 'Post a few words to the feed, with a poll of two to four answers if you like.',
    params: workspaceParams,
    body: z.object({ body: words(POST_MAX_LENGTH), poll: pollInput.optional() }),
    status: 201,
    response: z.object({ post }),
  }),
  'posts.save': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/posts/:postId/save',
    summary: 'Save a post for later, under the feed’s Saved tab; only you see it.',
    params: workspaceParams.extend({ postId: z.string() }),
    status: 204,
    response: null,
  }),
  'posts.unsave': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/posts/:postId/save',
    summary: 'Take a post off your saved ones; one never saved is the same.',
    params: workspaceParams.extend({ postId: z.string() }),
    status: 204,
    response: null,
  }),
  'posts.vote': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/posts/:postId/vote',
    summary: 'Vote in a post’s poll, or change your vote; one each.',
    params: workspaceParams.extend({ postId: z.string() }),
    body: z.object({ optionId: uuid }),
    response: z.object({ optionId: uuid }),
  }),
  'posts.unvote': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/posts/:postId/vote',
    summary: 'Take back your vote in a post’s poll; nothing to take back is the same.',
    params: workspaceParams.extend({ postId: z.string() }),
    status: 204,
    response: null,
  }),
  'posts.createPhoto': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/posts/photo',
    summary:
      'Post a photo to the feed; re-encoded and stripped of metadata, within the workspace’s storage. Add words with posts.update. An X-Robis-Meme-Caption header (URI-encoded, up to 80 characters) draws it across the photo as a meme.',
    params: workspaceParams,
    rawBody: 'image/*',
    status: 201,
    response: z.object({ post }),
  }),
  'posts.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/posts/:postId',
    summary: "Change your post's words, or a photo's caption (empty clears it).",
    params: postParams,
    body: z.object({ body: z.string().trim().max(POST_MAX_LENGTH) }),
    response: z.object({ post }),
  }),
  'posts.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/posts/:postId',
    summary: 'Take down your post, or as an admin, any.',
    params: postParams,
    status: 204,
    response: null,
  }),
  'posts.comments': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/posts/:postId/comments',
    summary: "A post's comments, oldest first.",
    params: postParams,
    response: z.object({ comments: z.array(comment) }),
  }),
  'posts.comment': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/posts/:postId/comments',
    summary: 'Comment on a post.',
    params: postParams,
    body: z.object({ body: words(POST_COMMENT_MAX_LENGTH) }),
    status: 201,
    response: z.object({ comment }),
  }),
  'posts.deleteComment': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/post-comments/:commentId',
    summary: 'Take down your comment, or as an admin, any.',
    params: workspaceParams.extend({ commentId: z.string() }),
    status: 204,
    response: null,
  }),
  'follows.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/follows',
    summary: 'Whom you follow and whom you muted here: yours alone to see.',
    params: workspaceParams,
    response: z.object({ following: z.array(uuid), muted: z.array(uuid) }),
  }),
  'follows.follow': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/follows/:userId',
    summary: 'Follow someone here, so the Following feed shows their posts.',
    params: personParams,
    status: 204,
    response: null,
  }),
  'follows.unfollow': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/follows/:userId',
    summary: 'Stop following someone here.',
    params: personParams,
    status: 204,
    response: null,
  }),
  'follows.mute': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/mutes/:userId',
    summary: 'Hide someone’s posts from your Everyone feed. Nobody is told.',
    params: personParams,
    status: 204,
    response: null,
  }),
  'follows.unmute': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/mutes/:userId',
    summary: 'Show someone’s posts on your Everyone feed again.',
    params: personParams,
    status: 204,
    response: null,
  }),
  'posts.react': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/posts/:postId/reactions/:reaction',
    summary: 'React to a post: celebrate, helpful, support, thanks or insightful.',
    params: postParams.extend({ reaction }),
    status: 204,
    response: null,
  }),
  'posts.unreact': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/posts/:postId/reactions/:reaction',
    summary: 'Take back a reaction.',
    params: postParams.extend({ reaction }),
    status: 204,
    response: null,
  }),
} as const;
