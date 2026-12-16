import { describe, expect, test } from 'bun:test';
import { ROOMS_SHOWN, roomsToSwitch } from '@robis/web/lib/room-switch.ts';

const rooms = [
  { id: 'r1', name: 'random' },
  { id: 'r2', name: 'design' },
  { id: 'r3', name: 'general' },
];

describe('roomsToSwitch', () => {
  test('lists rooms with messages waiting first, most waiting at the top', () => {
    const waiting = new Map([
      ['r1', 2],
      ['r3', 5],
    ]);
    const choices = roomsToSwitch(rooms, waiting, null);
    expect(choices.map((room) => room.label)).toEqual([
      '#general, 5 new',
      '#random, 2 new',
      '#design',
    ]);
    expect(choices.map((room) => room.group)).toEqual(['Waiting', 'Waiting', 'Rooms']);
  });

  test('lists the rest by name and marks the room open', () => {
    const choices = roomsToSwitch(rooms, new Map(), 'r3');
    expect(choices.map((room) => room.id)).toEqual(['r2', 'r3', 'r1']);
    expect(choices.find((room) => room.current)?.id).toBe('r3');
  });

  test('says 99+ past ninety-nine waiting', () => {
    const [first] = roomsToSwitch(rooms, new Map([['r2', 150]]), null);
    expect(first?.label).toBe('#design, 99+ new');
  });

  test('keeps the room open when there are more rooms than are shown', () => {
    const many = Array.from({ length: ROOMS_SHOWN + 5 }, (_, at) => ({
      id: `r${at}`,
      name: `room-${String(at).padStart(2, '0')}`,
    }));
    const last = `r${ROOMS_SHOWN + 4}`;
    const choices = roomsToSwitch(many, new Map(), last);
    expect(choices).toHaveLength(ROOMS_SHOWN);
    expect(choices.at(-1)?.id).toBe(last);
  });

  test('offers nothing when there are no rooms', () => {
    expect(roomsToSwitch([], new Map(), null)).toEqual([]);
  });
});
