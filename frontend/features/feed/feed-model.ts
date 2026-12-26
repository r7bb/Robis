import type { contracts, ResponseOf } from '@robis/shared';

/**
 * The feed as the page holds it (Phase 2c): pure, so where "new" ends and
 * how reactions read are tested without a browser.
 */

type FeedPage = ResponseOf<(typeof contracts)['feed.list']>;
export type FeedItem = FeedPage['items'][number];
export type Post = Extract<FeedItem, { kind: 'post' }>['post'];
export type Reaction = keyof Post['reactions'];

export const feedKey = (workspaceId: string) => ['feed', workspaceId] as const;

export const REACTION_NAMES: Record<Reaction, string> = {
  celebrate: 'Celebrate',
  helpful: 'Helpful',
  support: 'Support',
  thanks: 'Thanks',
  insightful: 'Insightful',
};

/** A small mark beside each name, decoration only: the name is what is read out. */
export const REACTION_MARKS: Record<Reaction, string> = {
  celebrate: '🎉',
  helpful: '💡',
  support: '🤝',
  thanks: '🙏',
  insightful: '✨',
};

/** When an item happened, whichever kind it is. */
function itemTime(item: FeedItem): string {
  if (item.kind === 'post') return item.post.createdAt;
  if (item.kind === 'thread') return item.thread.createdAt;
  return item.picture.createdAt;
}

export function itemKey(item: FeedItem): string {
  if (item.kind === 'post') return `post:${item.post.id}`;
  if (item.kind === 'thread') return `thread:${item.thread.id}`;
  return `picture:${item.picture.messageId}`;
}

/** Who an item is by, whichever kind it is. */
export function itemAuthor(item: FeedItem): string {
  if (item.kind === 'post') return item.post.authorId;
  if (item.kind === 'thread') return item.thread.authorId;
  return item.picture.authorId;
}

/**
 * The items since you last caught up, and the rest. What you posted before
 * this visit is never new to you; anything from this visit, yours included,
 * is shown. With no record yet, everything else loaded counts as new: the
 * first visit shows the feed, then says you are caught up.
 */
export function splitAtSeen(
  items: readonly FeedItem[],
  seenAt: string | null,
  me: string | null = null,
  arrivedAt: number = Number.POSITIVE_INFINITY,
): { fresh: FeedItem[]; earlier: FeedItem[] } {
  const seen = seenAt ? Date.parse(seenAt) : Number.NEGATIVE_INFINITY;
  const isFresh = (item: FeedItem) => {
    const at = Date.parse(itemTime(item));
    return at > arrivedAt || (itemAuthor(item) !== me && at > seen);
  };
  return { fresh: items.filter(isFresh), earlier: items.filter((item) => !isFresh(item)) };
}

/** The words a reaction's names are joined with, in the chosen language. */
export type ReactedWords = {
  you: string;
  someone: string;
  and: string;
  /** "one other", "3 others". */
  others: (count: number) => string;
};

const ENGLISH_WORDS: ReactedWords = {
  you: 'you',
  someone: 'someone',
  and: 'and',
  others: (count) => (count === 1 ? 'one other' : `${count} others`),
};

/**
 * Faces for a reaction, and what to say about them: you first if you
 * reacted, then up to two more by name; never a bare count of everyone.
 */
export function reactedBy(
  ids: readonly string[],
  me: string | null,
  names: ReadonlyMap<string, string>,
  words: ReactedWords = ENGLISH_WORDS,
): string {
  if (ids.length === 0) return '';
  const ordered = me && ids.includes(me) ? [me, ...ids.filter((id) => id !== me)] : [...ids];
  const named = ordered
    .slice(0, 2)
    .map((id) => (id === me ? words.you : (names.get(id) ?? words.someone)));
  const others = ordered.length - named.length;
  if (others === 0) return named.join(` ${words.and} `);
  return `${named.join(', ')} ${words.and} ${words.others(others)}`;
}

/** The post a link names (`#post-<id>`, from Copy link or an email), or null. */
export function linkedPostId(hash: string): string | null {
  const match = /^#post-([0-9a-f-]{36})$/i.exec(hash);
  return match ? match[1]!.toLowerCase() : null;
}

/** Whether these items hold that post. */
export function holdsPost(items: readonly FeedItem[], postId: string): boolean {
  return items.some((item) => itemKey(item) === `post:${postId}`);
}
