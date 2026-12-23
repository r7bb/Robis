import { describe, expect, test } from 'bun:test';
import { deliveryOf, newestOwnId, withSentMessage } from '@robis/web/features/chat/receipts.ts';
import { nameShown, placeInRun } from '@robis/web/features/chat/runs.ts';
import type { DirectMessage, DirectPage } from '@robis/web/features/direct/direct-model.ts';

/**
 * Direct messages drawn as a room's bubbles are: the same runs, names only
 * where more than two people talk, ticks from the others' read places, and
 * the server's copy of a sent message taking the place of the one shown
 * while sending.
 */

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 23, 9, minutes)).toISOString();

function message(id: string, authorId: string, createdAt: string): DirectMessage {
  return {
    id,
    conversationId: 'talk',
    body: `words ${id}`,
    createdAt,
    editedAt: null,
    authorId,
    authorName: authorId,
    image: null,
    reactions: [],
    pinnedAt: null,
    replyTo: null,
    fromBlocked: false,
  };
}

describe('names on bubbles', () => {
  test('between two people, no bubble carries a name', () => {
    expect(nameShown({ first: true, mine: false, group: false })).toBe(false);
    expect(nameShown({ first: true, mine: true, group: false })).toBe(false);
  });

  test('in a group, only the first of someone else’s run does, as in a room', () => {
    expect(nameShown({ first: true, mine: false, group: true })).toBe(true);
    expect(nameShown({ first: false, mine: false, group: true })).toBe(false);
    expect(nameShown({ first: true, mine: true, group: true })).toBe(false);
  });
});

describe('a conversation as bubbles', () => {
  const talk = [
    message('a', 'sam', at(0)),
    message('b', 'sam', at(1)),
    message('c', 'ana', at(2)),
    message('d', 'sam', at(3)),
  ];

  test('runs form as in a room: the face by the last, the tail on the first', () => {
    expect(placeInRun(talk, 0)).toEqual({ first: true, last: false });
    expect(placeInRun(talk, 1)).toEqual({ first: false, last: true });
    expect(placeInRun(talk, 2)).toEqual({ first: true, last: true });
  });

  test('"Read by" goes under your newest message, and its ticks follow the others’ reads', () => {
    expect(newestOwnId(talk, 'sam')).toBe('d');
    expect(newestOwnId(talk, 'bo')).toBeNull();
    const ana = [{ userId: 'ana', lastReadAt: at(2) }];
    expect(deliveryOf(at(1), ana)).toBe('read');
    expect(deliveryOf(at(3), ana)).toBe('delivered');
  });

  test('the server’s copy of a sent message goes in once, newest first', () => {
    const page: DirectPage = { messages: [talk[1]!, talk[0]!], nextCursor: null };
    const data = { pages: [page], pageParams: [undefined] };
    const sent = message('e', 'sam', at(4));

    const after = withSentMessage(data, sent);
    expect(after?.pages[0]?.messages.map((m) => m.id)).toEqual(['e', 'b', 'a']);
    // Already there (the live event was quicker): unchanged, never twice.
    expect(withSentMessage(after, sent)).toBe(after);
    expect(withSentMessage(undefined, sent)).toBeUndefined();
  });
});
