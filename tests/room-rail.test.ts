import { describe, expect, test } from 'bun:test';
import {
  heldOrder,
  lettersOf,
  railMode,
  railOrder,
  roomsWithNews,
  roomTiles,
} from '@robis/web/features/chat/room-rail.ts';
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
    const tiles = roomTiles(rooms, unread, new Set(), 'r-launch', []);
    expect(names(railOrder(tiles, []))).toEqual(['general', 'ops', 'design', 'launch', 'random']);
  });

  test('pinned rooms come next after #general, in the order pinned, waiting or not', () => {
    const unread = new Map([['r-ops', 9]]);
    const pinned = ['r-random', 'r-design'];
    const tiles = roomTiles(rooms, unread, new Set(), null, pinned);
    expect(names(railOrder(tiles, pinned))).toEqual([
      'general',
      'random',
      'design',
      'ops',
      'launch',
    ]);
  });

  test('#general stays at the top even when pinned or quiet, and is never marked pinned', () => {
    const tiles = roomTiles(rooms, new Map([['r-ops', 1]]), new Set(), null, ['r-general']);
    const ordered = railOrder(tiles, ['r-general']);
    expect(ordered[0]?.name).toBe('general');
    expect(ordered[0]?.pinned).toBe(false);
  });

  test('muted rooms go last and count nothing; the open room counts nothing', () => {
    const unread = new Map([
      ['r-ops', 5],
      ['r-design', 3],
    ]);
    const tiles = roomTiles(rooms, unread, new Set(['r-ops']), 'r-design', []);
    const ordered = railOrder(tiles, []);
    expect(names(ordered).at(-1)).toBe('ops');
    expect(ordered.find((tile) => tile.name === 'ops')?.waiting).toBe(0);
    expect(ordered.find((tile) => tile.name === 'design')?.waiting).toBe(0);
    expect(roomsWithNews(ordered)).toBe(0);
  });

  test('a held order keeps rooms where they were, and puts a new room at the end', () => {
    const tiles = roomTiles(rooms, new Map([['r-random', 3]]), new Set(), null, []);
    const held = ['r-general', 'r-design', 'r-launch', 'r-random'];
    expect(names(heldOrder(railOrder(tiles, []), held))).toEqual([
      'general',
      'design',
      'launch',
      'random',
      'ops',
    ]);
    expect(names(heldOrder(railOrder(tiles, []), null))[1]).toBe('random');
  });

  test('each tile says what a screen reader needs, with large counts capped', () => {
    const tiles = roomTiles(rooms, new Map([['r-ops', 500]]), new Set(), 'r-general', ['r-ops']);
    expect(tiles.find((tile) => tile.name === 'ops')?.label).toBe('#ops, pinned, 99+ unread');
    expect(tiles.find((tile) => tile.name === 'general')?.label).toBe('#general, open');
  });
});

describe('how a room is drawn on the rail', () => {
  test('the card on hover says what waits, where you are, pins and mutes, and the topic', () => {
    const tiles = roomTiles(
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

  test('two letters: the first of two words, or the first two of one', () => {
    expect(lettersOf('general')).toBe('Ge');
    expect(lettersOf('design-system')).toBe('DS');
    expect(lettersOf('q4_launch_plan')).toBe('QL');
    expect(lettersOf('x')).toBe('X');
  });

  test('names from a wide panel, letters when narrow or not yet measured', () => {
    expect(railMode(640)).toBe('names');
    expect(railMode(360)).toBe('letters');
    expect(railMode(null)).toBe('letters');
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
