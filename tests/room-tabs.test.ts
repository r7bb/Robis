import { describe, expect, test } from 'bun:test';
import {
  heldOrder,
  listedLabelOf,
  previewOf,
  roomsMatching,
  roomTabs,
  stepRoom,
  tabOrder,
} from '@robis/web/features/chat/room-tabs.ts';
import { PINNED_ROOMS_MAX, pinnedFrom, togglePinned } from '@robis/web/lib/pinned-rooms.ts';

const rooms = [
  { id: 'r-launch', name: 'launch' },
  { id: 'r-general', name: 'general' },
  { id: 'r-design', name: 'design' },
  { id: 'r-random', name: 'random' },
  { id: 'r-ops', name: 'ops' },
];

const names = (tiles: { name: string }[]) => tiles.map((tile) => tile.name);

describe('the order of the chat’s rooms', () => {
  test('#general first, then waiting rooms most first, then quiet ones by name', () => {
    const unread = new Map([
      ['r-design', 2],
      ['r-ops', 7],
      ['r-general', 4],
    ]);
    const tiles = roomTabs(rooms, unread, new Set(), 'r-launch', []);
    expect(names(tabOrder(tiles, []))).toEqual(['general', 'ops', 'design', 'launch', 'random']);
  });

  test('pinned rooms come next after #general, in the order pinned, waiting or not', () => {
    const unread = new Map([['r-ops', 9]]);
    const pinned = ['r-random', 'r-design'];
    const tiles = roomTabs(rooms, unread, new Set(), null, pinned);
    expect(names(tabOrder(tiles, pinned))).toEqual([
      'general',
      'random',
      'design',
      'ops',
      'launch',
    ]);
  });

  test('#general stays at the top even when pinned or quiet, and is never marked pinned', () => {
    const tiles = roomTabs(rooms, new Map([['r-ops', 1]]), new Set(), null, ['r-general']);
    const ordered = tabOrder(tiles, ['r-general']);
    expect(ordered[0]?.name).toBe('general');
    expect(ordered[0]?.pinned).toBe(false);
  });

  test('muted rooms go last and count nothing; the open room counts nothing', () => {
    const unread = new Map([
      ['r-ops', 5],
      ['r-design', 3],
    ]);
    const tiles = roomTabs(rooms, unread, new Set(['r-ops']), 'r-design', []);
    const ordered = tabOrder(tiles, []);
    expect(names(ordered).at(-1)).toBe('ops');
    expect(ordered.find((tile) => tile.name === 'ops')?.waiting).toBe(0);
    expect(ordered.find((tile) => tile.name === 'design')?.waiting).toBe(0);
    expect(ordered.every((tab) => tab.waiting === 0)).toBe(true);
  });

  test('a held order keeps rooms where they were, and puts a new room at the end', () => {
    const tiles = roomTabs(rooms, new Map([['r-random', 3]]), new Set(), null, []);
    const held = ['r-general', 'r-design', 'r-launch', 'r-random'];
    expect(names(heldOrder(tabOrder(tiles, []), held))).toEqual([
      'general',
      'design',
      'launch',
      'random',
      'ops',
    ]);
    expect(names(heldOrder(tabOrder(tiles, []), null))[1]).toBe('random');
  });

  test('each tile says what a screen reader needs, with large counts capped', () => {
    const tiles = roomTabs(rooms, new Map([['r-ops', 500]]), new Set(), 'r-general', ['r-ops']);
    expect(tiles.find((tile) => tile.name === 'ops')?.label).toBe('#ops, pinned, 99+ unread');
    expect(tiles.find((tile) => tile.name === 'general')?.label).toBe('#general, open');
  });
});

describe('what a room’s tab says', () => {
  test('the card on hover says what waits, where you are, pins and mutes, and the topic', () => {
    const tiles = roomTabs(
      [
        { id: 'a', name: 'launch', topic: '  Ship it  ' },
        { id: 'b', name: 'general', topic: null },
        { id: 'c', name: 'ops' },
      ],
      new Map([['a', 3]]),
      new Set(['c']),
      'b',
      ['a'],
    );
    expect(tiles.map((tile) => [tile.facts, tile.topic])).toEqual([
      [['3 unread', 'Pinned'], 'Ship it'],
      [['Open'], null],
      [['Muted'], null],
    ]);
  });

  test('a room’s last message is its writer’s first name and words, cut when long', () => {
    expect(
      previewOf({ authorName: 'Mia Lindqvist', body: 'Standup  moved\nto 10:15', image: null }),
    ).toBe('Mia: Standup moved to 10:15');
    expect(previewOf({ authorName: 'John', body: '', image: { id: 'x' } })).toBe(
      'John sent a picture',
    );
    const long = previewOf({ authorName: 'Ada', body: 'word '.repeat(40), image: null });
    expect(long.length).toBeLessThanOrEqual('Ada: '.length + 90);
    expect(long.endsWith('\u2026')).toBe(true);
  });

  test('your own last message is headed "You", as chat apps list it', () => {
    const mine = { authorId: 'me', authorName: 'Visitor', body: 'On it', image: null };
    expect(previewOf(mine, 'me')).toBe('You: On it');
    expect(previewOf({ ...mine, body: '', image: { id: 'x' } }, 'me')).toBe('You sent a picture');
    expect(previewOf(mine, 'someone-else')).toBe('Visitor: On it');
    expect(previewOf(mine)).toBe('Visitor: On it');
  });

  test('a tab, its card and its preview in Spanish', () => {
    const tiles = roomTabs(
      rooms,
      new Map([['r-ops', 500]]),
      new Set(['r-random']),
      'r-general',
      ['r-ops'],
      'es',
    );
    const ops = tiles.find((tile) => tile.name === 'ops');
    expect(ops?.label).toBe('#ops, fijada, 99+ sin leer');
    expect(ops?.facts).toEqual(['99+ sin leer', 'Fijada']);
    const general = tiles.find((tile) => tile.name === 'general');
    expect(general?.label).toBe('#general, abierta');
    expect(general?.facts).toEqual(['Abierta']);
    expect(tiles.find((tile) => tile.name === 'random')?.facts).toEqual(['Silenciada']);
    expect(listedLabelOf({ label: '#general, abierta, fijada' }, 'es')).toBe('#general, fijada');
    const mine = { authorId: 'me', authorName: 'Visitor', body: '', image: { id: 'x' } };
    expect(previewOf(mine, 'me', 'es')).toBe('Enviaste una foto');
    expect(previewOf({ ...mine, body: 'Listo' }, 'me', 'es')).toBe('Tú: Listo');
    expect(previewOf({ authorName: 'John', body: '', image: null }, null, 'es')).toBe(
      'John escribió',
    );
    expect(previewOf({ authorName: ' ', body: 'Hola', image: null }, null, 'es')).toBe(
      'Alguien: Hola',
    );
  });
});

describe('pinned rooms kept on this device', () => {
  test('a kept list is read only if it is one, each room once, up to the cap', () => {
    expect(pinnedFrom('nope')).toEqual([]);
    expect(pinnedFrom(['a', 'a', 3, '', 'b'])).toEqual(['a', 'b']);
    const many = Array.from({ length: PINNED_ROOMS_MAX + 4 }, (_, i) => `r${i}`);
    expect(pinnedFrom(many)).toHaveLength(PINNED_ROOMS_MAX);
  });

  test('pinning adds at the end, unpinning takes it off, a full list pins no more', () => {
    expect(togglePinned(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePinned(['a', 'b'], 'a')).toEqual(['b']);
    const full = Array.from({ length: PINNED_ROOMS_MAX }, (_, i) => `r${i}`);
    expect(togglePinned(full, 'extra')).toBe(full);
  });
});

describe('the room either side of the open one', () => {
  const order = ['general', 'ops', 'design'];

  test('steps along the tabs as they are shown', () => {
    expect(stepRoom(order, 'general', 1)).toBe('ops');
    expect(stepRoom(order, 'design', -1)).toBe('ops');
  });

  test('goes round from the last to the first, and back', () => {
    expect(stepRoom(order, 'design', 1)).toBe('general');
    expect(stepRoom(order, 'general', -1)).toBe('design');
  });

  test('with no room open, starts from the first', () => {
    expect(stepRoom(order, null, 1)).toBe('general');
  });

  test('has nowhere to go with one room or none', () => {
    expect(stepRoom(['general'], 'general', 1)).toBeNull();
    expect(stepRoom([], null, 1)).toBeNull();
  });
});

describe('a room in the list of every room', () => {
  test('leaves out "open", since the list ticks the open room', () => {
    expect(listedLabelOf({ label: '#general, open, 3 unread' })).toBe('#general, 3 unread');
  });

  test('keeps every other fact', () => {
    expect(listedLabelOf({ label: '#design, pinned, muted' })).toBe('#design, pinned, muted');
  });
});

describe('finding a room in the list', () => {
  const found = (query: string) =>
    roomsMatching(
      roomTabs(
        [
          { id: 'g', name: 'general', topic: 'Anything else' },
          { id: 'd', name: 'design', topic: 'Screens and type' },
          { id: 'l', name: 'launch', topic: null },
        ],
        new Map(),
        new Set(),
        null,
        [],
      ),
      query,
    ).map((tab) => tab.id);

  test('an empty box keeps every room, in the order given', () => {
    expect(found('')).toEqual(['g', 'd', 'l']);
    expect(found('   ')).toEqual(['g', 'd', 'l']);
  });

  test('matches a name or a topic, whatever the case, a leading # ignored', () => {
    expect(found('LAUN')).toEqual(['l']);
    expect(found('#des')).toEqual(['d']);
    expect(found('screens')).toEqual(['d']);
    expect(found('zzz')).toEqual([]);
  });

  test('rooms whose name matches come before those matched by topic alone', () => {
    const tabs = roomTabs(
      [
        { id: 'a', name: 'ops', topic: 'Design reviews happen here' },
        { id: 'b', name: 'design', topic: null },
      ],
      new Map(),
      new Set(),
      null,
      [],
    );
    expect(roomsMatching(tabs, 'design').map((tab) => tab.id)).toEqual(['b', 'a']);
  });
});
