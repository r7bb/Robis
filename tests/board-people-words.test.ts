import { describe, expect, test } from 'bun:test';
import {
  ACCESS_EVENT_KEYS,
  addablePeople,
  keptOnBoard,
  mayTakeOff,
} from '@robis/web/features/board/board-people-words.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/** The People section of a private board, without a browser. */

describe('who can be added', () => {
  test('everyone not on the board, by name', () => {
    const members = [
      { userId: 'c', name: 'Cleo' },
      { userId: 'a', name: 'Ana' },
      { userId: 'b', name: 'Bo' },
    ];
    expect(addablePeople(members, [{ userId: 'b' }]).map((p) => p.name)).toEqual(['Ana', 'Cleo']);
    expect(addablePeople(members, members)).toEqual([]);
  });
});

describe('who stays when a board is made private', () => {
  test('only those ticked who are still offered', () => {
    const losing = [
      { userId: 'a', name: 'Ana' },
      { userId: 'b', name: 'Bo' },
    ];
    expect(keptOnBoard(losing, new Set(['b', 'gone']))).toEqual(['b']);
    expect(keptOnBoard(losing, new Set())).toEqual([]);
  });
});

describe('taking someone off', () => {
  test('anyone may leave; only a manager takes others off', () => {
    expect(mayTakeOff({ userId: 'me' }, { id: 'me', canManage: false })).toBe(true);
    expect(mayTakeOff({ userId: 'you' }, { id: 'me', canManage: false })).toBe(false);
    expect(mayTakeOff({ userId: 'you' }, { id: 'me', canManage: true })).toBe(true);
  });
});

describe('the changes read as sentences', () => {
  test('in both languages, naming who did it', () => {
    for (const key of Object.values(ACCESS_EVENT_KEYS)) {
      expect(en[key]).toContain('{actor}');
      expect(es[key]).toContain('{actor}');
    }
  });
});
