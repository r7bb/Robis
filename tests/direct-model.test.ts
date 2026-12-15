import { describe, expect, test } from 'bun:test';
import {
  closedBecause,
  conversationName,
  MARK_ALL_MAX,
  periodLabel,
  unreadIds,
} from '@robis/web/features/direct/direct-model.ts';

const person = (name: string, left = false) => ({ id: crypto.randomUUID(), name, left });

describe('what a conversation is called', () => {
  test('one or two people by full name, more by first names and a count', () => {
    expect(conversationName({ people: [person('Sam Lee')] })).toBe('Sam Lee');
    expect(conversationName({ people: [person('Sam Lee'), person('Ana Ruiz')] })).toBe(
      'Sam Lee and Ana Ruiz',
    );
    expect(
      conversationName({
        people: [person('Sam Lee'), person('Ana Ruiz'), person('Kim Park'), person('Jo Bell')],
      }),
    ).toBe('Sam, Ana and 2 more');
  });

  test('a pair whose other account is gone says so', () => {
    expect(conversationName({ people: [] })).toBe('A deleted account');
  });
});

describe('why a conversation is read-only', () => {
  test('nothing while it is open', () => {
    expect(closedBecause({ readOnly: false, people: [person('Sam')] })).toBeNull();
  });

  test('someone gone, or closed', () => {
    expect(closedBecause({ readOnly: true, people: [person('Sam', true)] })).toContain(
      'no longer here',
    );
    expect(closedBecause({ readOnly: true, people: [person('Sam')] })).toContain('closed');
  });

  test('a group everyone else has left', () => {
    expect(
      closedBecause({
        readOnly: true,
        isGroup: true,
        people: [person('Sam', true), person('Ana', true)],
      }),
    ).toBe('Everyone else has left, so this conversation is read-only.');
  });
});

describe('a retention period as an owner reads it', () => {
  test('whole years read as years, anything else as days', () => {
    expect(periodLabel(365)).toBe('1 year');
    expect(periodLabel(730)).toBe('2 years');
    expect(periodLabel(90)).toBe('90 days');
    expect(periodLabel(1)).toBe('1 day');
  });
});

describe('Mark all read', () => {
  const at = (id: string, unread: number, muted = false) => ({ id, unread, muted });

  test('takes every conversation with something unread, muted ones too', () => {
    expect(unreadIds([at('a', 2), at('b', 0), at('c', 1, true)])).toEqual(['a', 'c']);
  });

  test('none waiting, nothing to mark', () => {
    expect(unreadIds([at('a', 0)])).toEqual([]);
  });

  test('at most so many at once, the rate the server takes', () => {
    const many = Array.from({ length: MARK_ALL_MAX + 5 }, (_, n) => at(`c${n}`, 1));
    expect(unreadIds(many)).toHaveLength(MARK_ALL_MAX);
  });
});
