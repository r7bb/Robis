import { describe, expect, test } from 'bun:test';
import { MESSAGE_REACTIONS } from '@robis/shared';
import {
  firstUnread,
  hasEditableWords,
  isEditLastKey,
  jumpAfter,
  lastOwnMessage,
  MESSAGE_REACTION_FACES,
  namesMe,
  nextWaitingRoom,
  placeBefore,
  roomsWaiting,
  SEEK_PAGES_MAX,
  seekNext,
} from '@robis/web/features/chat/chat-place.ts';

/** Where "New" goes in a room, and how each quick reaction looks. */

const at = (minute: number) => new Date(Date.UTC(2026, 10, 24, 10, minute)).toISOString();
const message = (id: string, authorId: string, minute: number) => ({
  id,
  authorId,
  createdAt: at(minute),
});

describe('the New line', () => {
  const messages = [
    message('m1', 'them', 1),
    message('m2', 'me', 5),
    message('m3', 'them', 6),
    message('m4', 'them', 7),
  ];

  test('goes before the first message by someone else after your place', () => {
    expect(firstUnread(messages, at(2), 'me')).toBe('m3');
    expect(firstUnread(messages, at(0), 'me')).toBe('m1');
  });

  test('nowhere when nothing was new, or everything new is yours', () => {
    expect(firstUnread(messages, null, 'me')).toBeNull();
    expect(firstUnread(messages, at(7), 'me')).toBeNull();
    expect(firstUnread([message('m2', 'me', 5)], at(2), 'me')).toBeNull();
  });
});

describe('quick reactions', () => {
  test('each has a glyph and a name a screen reader says', () => {
    for (const reaction of MESSAGE_REACTIONS) {
      expect(MESSAGE_REACTION_FACES[reaction].glyph.length).toBeGreaterThan(0);
      expect(MESSAGE_REACTION_FACES[reaction].name).toMatch(/^[A-Z]/);
    }
  });
});

describe('the message Up edits', () => {
  const messages = [
    { id: 'm1', authorId: 'me', body: 'First' },
    { id: 'm2', authorId: 'ben', body: 'Hi' },
    { id: 'm3', authorId: 'me', body: 'Second' },
    { id: 'm4', authorId: 'me', body: '' },
    { id: 'm5', authorId: 'ben', body: 'Later' },
  ];

  test('the newest one I wrote with words, passing over a picture alone and others’', () => {
    expect(lastOwnMessage(messages, 'me')).toBe('m3');
  });

  test('a poll of mine is passed over: its question stays as people voted on it', () => {
    const poll = { multiple: false };
    expect(
      lastOwnMessage([...messages, { id: 'm6', authorId: 'me', body: 'Lunch?', poll }], 'me'),
    ).toBe('m3');
    expect(hasEditableWords({ body: 'Lunch?', poll })).toBe(false);
    expect(hasEditableWords({ body: 'Lunch?', poll: null })).toBe(true);
    expect(hasEditableWords({ body: '' })).toBe(false);
  });

  test('none when I have written nothing here, or am not known yet', () => {
    expect(lastOwnMessage(messages, 'cal')).toBeNull();
    expect(lastOwnMessage(messages, null)).toBeNull();
    expect(lastOwnMessage([], 'me')).toBeNull();
  });
});

describe('Up in an empty box edits the last thing you wrote', () => {
  const key = (over: Partial<Parameters<typeof isEditLastKey>[0]> = {}) => ({
    key: 'ArrowUp',
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    ...over,
  });

  test('Up alone, in an empty box', () => {
    expect(isEditLastKey(key(), '')).toBe(true);
  });

  test('not with words in the box, another key, or a key held with it', () => {
    expect(isEditLastKey(key(), 'half a thought')).toBe(false);
    expect(isEditLastKey(key({ key: 'ArrowDown' }), '')).toBe(false);
    for (const held of ['shiftKey', 'metaKey', 'ctrlKey', 'altKey'] as const) {
      expect(isEditLastKey(key({ [held]: true }), '')).toBe(false);
    }
  });
});

describe('rooms waiting', () => {
  const rooms = [{ id: 'general' }, { id: 'random' }, { id: 'design' }];

  test('the rooms with messages waiting, the open one left out', () => {
    const unread = new Map([
      ['general', 3],
      ['random', 0],
      ['design', 12],
    ]);
    expect(roomsWaiting(rooms, unread, 'general')).toEqual(['design']);
    expect(roomsWaiting(rooms, unread, null)).toEqual(['general', 'design']);
  });

  test('none waiting, none to mark', () => {
    expect(roomsWaiting(rooms, new Map(), 'general')).toEqual([]);
  });
});

describe('the next room waiting', () => {
  const rooms = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const unread = new Map([
    ['a', 2],
    ['c', 0],
    ['d', 5],
  ]);

  test('the next one after the open room with messages waiting', () => {
    expect(nextWaitingRoom(rooms, unread, 'b')).toBe('d');
  });

  test('round from the top past the last', () => {
    expect(nextWaitingRoom(rooms, unread, 'd')).toBe('a');
  });

  test('from no open room, the first waiting', () => {
    expect(nextWaitingRoom(rooms, unread, null)).toBe('a');
  });

  test('only the open room waiting, or none: nowhere to go', () => {
    expect(nextWaitingRoom(rooms, new Map([['b', 3]]), 'b')).toBeNull();
    expect(nextWaitingRoom(rooms, new Map(), 'b')).toBeNull();
    expect(nextWaitingRoom([], unread, null)).toBeNull();
  });
});

describe('placeBefore', () => {
  test('is a millisecond before the message, so New lands on it', () => {
    const messages = [
      { id: 'a', authorId: 'them', createdAt: '2026-12-08T10:00:00.000Z' },
      { id: 'b', authorId: 'them', createdAt: '2026-12-08T10:00:05.250Z' },
      { id: 'c', authorId: 'them', createdAt: '2026-12-08T10:00:09.000Z' },
    ];
    expect(placeBefore('2026-12-08T10:00:05.250Z')).toBe('2026-12-08T10:00:05.249Z');
    expect(firstUnread(messages, placeBefore(messages[1]!.createdAt), 'me')).toBe('b');
  });
});

describe('seekNext', () => {
  const base = { found: false, hasOlder: true, pagesTried: 0, failed: false };

  test('shows the message once it is loaded', () => {
    expect(seekNext({ ...base, found: true })).toBe('reveal');
    expect(seekNext({ ...base, found: true, hasOlder: false })).toBe('reveal');
  });

  test('loads the next older page while there is one', () => {
    expect(seekNext(base)).toBe('load');
    expect(seekNext({ ...base, pagesTried: SEEK_PAGES_MAX - 1 })).toBe('load');
  });

  test('gives up when a page fails, at the start of the room, or after looking far enough back', () => {
    expect(seekNext({ ...base, failed: true })).toBe('give-up');
    expect(seekNext({ ...base, hasOlder: false })).toBe('give-up');
    expect(seekNext({ ...base, pagesTried: SEEK_PAGES_MAX })).toBe('give-up');
  });
});

describe('namesMe', () => {
  test('a message that @names the reader, however written', () => {
    expect(namesMe('@ben can you look?', 'ben')).toBe(true);
    expect(namesMe('Over to @Ben.', 'ben')).toBe(true);
    expect(namesMe('thanks @ada and @ben', 'Ben')).toBe(true);
  });

  test('not another name that starts the same, an email, or nobody signed in', () => {
    expect(namesMe('@benjamin look', 'ben')).toBe(false);
    expect(namesMe('mail ben@example.com', 'ben')).toBe(false);
    expect(namesMe('@ben look', null)).toBe(false);
  });
});

describe('the way back to the newest message', () => {
  const start = { away: false, fresh: 0 };

  test('offered once well up in the history, counting what arrives', () => {
    const up = jumpAfter(start, { type: 'scrolled', away: true });
    expect(up).toEqual({ away: true, fresh: 0 });
    const two = jumpAfter(jumpAfter(up, { type: 'arrived' }), { type: 'arrived' });
    expect(two).toEqual({ away: true, fresh: 2 });
  });

  test('at the end, what arrives is simply read: nothing counted', () => {
    expect(jumpAfter(start, { type: 'arrived' })).toBe(start);
  });

  test('back at the end, by scrolling or by the button, the count goes', () => {
    const waiting = { away: true, fresh: 3 };
    expect(jumpAfter(waiting, { type: 'scrolled', away: false })).toEqual(start);
    expect(jumpAfter(waiting, { type: 'jumped' })).toEqual(start);
  });

  test('a scroll that changes nothing keeps the same state, so nothing redraws', () => {
    const up = { away: true, fresh: 1 };
    expect(jumpAfter(up, { type: 'scrolled', away: true })).toBe(up);
    expect(jumpAfter(start, { type: 'scrolled', away: false })).toBe(start);
    expect(jumpAfter(start, { type: 'jumped' })).toBe(start);
  });
});
