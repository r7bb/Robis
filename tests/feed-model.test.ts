import { describe, expect, test } from 'bun:test';
import {
  type FeedItem,
  holdsPost,
  linkedPostId,
  reactedBy,
  splitAtSeen,
} from '@robis/web/features/feed/feed-model.ts';

/** Where the feed's "new" ends, and how reactions read (Phase 2c). */

function postAt(id: string, createdAt: string): FeedItem {
  return {
    kind: 'post',
    post: {
      id,
      authorId: 'a',
      kind: 'text',
      body: id,
      authorName: null,
      photo: null,
      createdAt,
      editedAt: null,
      commentCount: 0,
      reactions: { celebrate: [], helpful: [], support: [], thanks: [], insightful: [] },
      poll: null,
      saved: false,
    },
  };
}

describe('the caught-up line', () => {
  const items = [
    postAt('c', '2026-11-20T12:00:00.000Z'),
    postAt('b', '2026-11-20T11:00:00.000Z'),
    postAt('a', '2026-11-20T10:00:00.000Z'),
  ];

  test('falls after what came since you last caught up', () => {
    const { fresh, earlier } = splitAtSeen(items, '2026-11-20T10:30:00.000Z');
    expect(fresh.map((i) => (i.kind === 'post' ? i.post.id : ''))).toEqual(['c', 'b']);
    expect(earlier).toHaveLength(1);
  });

  test('with no record yet, everything loaded is new', () => {
    expect(splitAtSeen(items, null).fresh).toHaveLength(3);
  });

  test('what you posted before this visit is not new to you; this visit’s is shown', () => {
    expect(splitAtSeen(items, null, 'a').fresh).toEqual([]);
    const arrived = Date.parse('2026-11-20T11:30:00.000Z');
    const shown = splitAtSeen(items, null, 'a', arrived).fresh;
    expect(shown.map((i) => (i.kind === 'post' ? i.post.id : ''))).toEqual(['c']);
  });
});

describe('who reacted', () => {
  const names = new Map([
    ['me', 'Me'],
    ['sam', 'Sam'],
    ['kim', 'Kim'],
    ['lee', 'Lee'],
  ]);

  test('says you first, then names, then how many others', () => {
    expect(reactedBy([], 'me', names)).toBe('');
    expect(reactedBy(['sam'], 'me', names)).toBe('Sam');
    expect(reactedBy(['sam', 'me'], 'me', names)).toBe('you and Sam');
    expect(reactedBy(['sam', 'kim', 'me'], 'me', names)).toBe('you, Sam and one other');
    expect(reactedBy(['sam', 'kim', 'lee', 'me'], 'me', names)).toBe('you, Sam and 2 others');
  });
});

describe('a link to one post', () => {
  const ID = '6a1e2f3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b';

  test('names the post in #post-<id>, and nothing else', () => {
    expect(linkedPostId(`#post-${ID}`)).toBe(ID);
    expect(linkedPostId(`#post-${ID.toUpperCase()}`)).toBe(ID);
    expect(linkedPostId('#message-1')).toBeNull();
    expect(linkedPostId('#post-not-an-id')).toBeNull();
    expect(linkedPostId('')).toBeNull();
  });

  test('is found among the feed’s items when it is there', () => {
    const items = [
      { kind: 'post', post: { id: ID } },
      { kind: 'thread', thread: { id: 'other' } },
    ] as unknown as Parameters<typeof holdsPost>[0];
    expect(holdsPost(items, ID)).toBe(true);
    expect(holdsPost(items, '00000000-0000-4000-8000-000000000000')).toBe(false);
  });
});

describe('who reacted, in another language', () => {
  const names = new Map([
    ['sam', 'Sam'],
    ['kim', 'Kim'],
  ]);
  const spanish = {
    you: 'tú',
    someone: 'alguien',
    and: 'y',
    others: (count: number) => (count === 1 ? 'otra persona' : `${count} personas más`),
  };

  test('joins the names with the chosen language’s words', () => {
    expect(reactedBy(['sam', 'me'], 'me', names, spanish)).toBe('tú y Sam');
    expect(reactedBy(['sam', 'kim', 'me'], 'me', names, spanish)).toBe('tú, Sam y otra persona');
    expect(reactedBy(['sam', 'kim', 'x', 'me'], 'me', names, spanish)).toBe(
      'tú, Sam y 2 personas más',
    );
    expect(reactedBy(['x'], 'me', names, spanish)).toBe('alguien');
  });
});
