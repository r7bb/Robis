import { describe, expect, test } from 'bun:test';
import { BROADCAST_ROOMS_MAX } from '@robis/shared/limits';
import {
  ALSO_TO_MAX,
  alsoSendState,
  findRooms,
  otherRooms,
  roomList,
  togglePick,
} from '@robis/web/features/chat/also-send.ts';

/**
 * Also send to: the rooms a message goes to besides the one it is written
 * in. Picked from the other rooms, ten in all at most, kept to the room they
 * were picked in, and set aside while a reply or a poll is being written.
 */

const rooms = [
  { id: 'g', name: 'general' },
  { id: 'o', name: 'ops' },
  { id: 'd', name: 'design' },
  { id: 's', name: 'sales' },
];

describe('the rooms on offer', () => {
  test('every other room, by name', () => {
    expect(otherRooms(rooms, 'g').map((room) => room.name)).toEqual(['design', 'ops', 'sales']);
  });

  test('a find box matches part of a name, with or without its #, case and accents aside', () => {
    const offered = otherRooms([...rooms, { id: 'c', name: 'café' }], 'g');
    expect(findRooms(offered, 'ES').map((room) => room.name)).toEqual(['design', 'sales']);
    expect(findRooms(offered, '#op').map((room) => room.name)).toEqual(['ops']);
    expect(findRooms(offered, 'cafe').map((room) => room.name)).toEqual(['café']);
    expect(findRooms(offered, '  ')).toEqual(offered);
  });
});

describe('picking rooms', () => {
  test('ten rooms in all, this one among them', () => {
    expect(ALSO_TO_MAX).toBe(BROADCAST_ROOMS_MAX - 1);
  });

  test('a pick toggles, and a new list comes back each time', () => {
    const none: string[] = [];
    const one = togglePick(none, 'o');
    expect(one).toEqual(['o']);
    expect(none).toEqual([]);
    expect(togglePick(one, 'o')).toEqual([]);
  });

  test('past the most, another pick is refused but one can still be taken off', () => {
    const full = Array.from({ length: ALSO_TO_MAX }, (_, index) => `r${index}`);
    expect(togglePick(full, 'extra')).toBe(full);
    expect(togglePick(full, 'r0')).toHaveLength(ALSO_TO_MAX - 1);
  });
});

describe('what the box sends to', () => {
  const base = { from: 'g', picked: ['o', 'd'] };

  test('this room first, then the picked rooms that still exist', () => {
    const state = alsoSendState(base, { here: 'g', rooms, replying: false, pollOpen: false });
    expect(state).toMatchObject({ offered: true, note: null });
    expect(state.picked.map((room) => room.name)).toEqual(['ops', 'design']);
    expect(state.channelIds).toEqual(['g', 'o', 'd']);
    const gone = alsoSendState(base, {
      here: 'g',
      rooms: rooms.filter((room) => room.id !== 'd'),
      replying: false,
      pollOpen: false,
    });
    expect(gone.channelIds).toEqual(['g', 'o']);
  });

  test('picks made in another room do not follow you here', () => {
    const state = alsoSendState(base, { here: 's', rooms, replying: false, pollOpen: false });
    expect(state.picked).toEqual([]);
    expect(state.channelIds).toEqual(['s']);
  });

  test('a reply or a poll stays in this room, and says so while rooms are picked', () => {
    const replying = alsoSendState(base, { here: 'g', rooms, replying: true, pollOpen: false });
    expect(replying).toMatchObject({ offered: false, channelIds: ['g'] });
    expect(replying.note).toBe('A reply goes to this room only, not to #ops or #design.');
    const polling = alsoSendState(base, { here: 'g', rooms, replying: false, pollOpen: true });
    expect(polling).toMatchObject({ offered: false, channelIds: ['g'] });
    expect(polling.note).toBe('A poll goes to this room only, not to #ops or #design.');
    const nothingPicked = alsoSendState(
      { from: 'g', picked: [] },
      { here: 'g', rooms, replying: true, pollOpen: false },
    );
    expect(nothingPicked.note).toBeNull();
  });

  test('the note in Spanish', () => {
    const at = { here: 'g', rooms, replying: true, pollOpen: false };
    expect(alsoSendState(base, at, 'es').note).toBe(
      'Una respuesta va solo a esta sala, no a #ops o #design.',
    );
    expect(alsoSendState(base, { ...at, replying: false, pollOpen: true }, 'es').note).toBe(
      'Una encuesta va solo a esta sala, no a #ops o #design.',
    );
  });
});

describe('room lists in words', () => {
  test('one, two, and more', () => {
    expect(roomList(['ops'])).toBe('#ops');
    expect(roomList(['ops', 'design'])).toBe('#ops and #design');
    expect(roomList(['general', 'ops', 'design'])).toBe('#general, #ops and #design');
    // After 'not to' the list takes 'or'.
    expect(roomList(['ops', 'design'], 'or')).toBe('#ops or #design');
    // A room whose name is not known yet is left out, never shown as a bare '#'.
    expect(roomList(['', 'ops', 'design'])).toBe('#ops and #design');
  });

  test('in Spanish, joined by y and o', () => {
    expect(roomList(['general', 'ops', 'design'], 'and', 'es')).toBe('#general, #ops y #design');
    expect(roomList(['ops', 'design'], 'or', 'es')).toBe('#ops o #design');
  });
});
