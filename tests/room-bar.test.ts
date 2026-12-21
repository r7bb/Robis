import { describe, expect, test } from 'bun:test';
import { UNREAD_SHOWN_MAX } from '@robis/shared';
import { roomPills, roomsWithNews } from '@robis/web/features/chat/room-bar.ts';

/** The chat's row of rooms says what waits in each, so #general is not missed. */

const rooms = [
  { id: 'g', name: 'general' },
  { id: 'd', name: 'design' },
  { id: 'r', name: 'random' },
];

describe('the row of rooms', () => {
  test('keeps the list order and counts what waits in rooms you are not in', () => {
    const pills = roomPills(
      rooms,
      new Map([
        ['g', 3],
        ['d', 2],
      ]),
      new Set(),
      'd',
    );
    expect(pills.map((p) => p.name)).toEqual(['general', 'design', 'random']);
    expect(pills.map((p) => p.badge)).toEqual(['3', null, null]);
    expect(pills[1]).toMatchObject({ here: true, waiting: 0, label: '#design, open' });
    expect(pills[0]?.label).toBe('#general, 3 unread');
    expect(roomsWithNews(pills)).toBe(1);
  });

  test('a muted room shows no count, and says it is muted', () => {
    const [general] = roomPills(rooms, new Map([['g', 5]]), new Set(['g']), 'd');
    expect(general).toMatchObject({
      waiting: 0,
      badge: null,
      muted: true,
      label: '#general, muted',
    });
  });

  test('a large count is capped as everywhere else', () => {
    const [general] = roomPills(rooms, new Map([['g', UNREAD_SHOWN_MAX + 40]]), new Set(), null);
    expect(general?.badge).toBe(`${UNREAD_SHOWN_MAX}+`);
  });
});
