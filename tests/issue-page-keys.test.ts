import { describe, expect, test } from 'bun:test';
import {
  ISSUE_PAGE_SHORTCUTS,
  issueKeyAction,
  issueKeyOutcome,
} from '@robis/web/features/issues/issue-page-keys.ts';

/** Single keys on an issue's page. */
describe('issue page keys', () => {
  const press = (key: string, over: Partial<Parameters<typeof issueKeyAction>[0]> = {}) =>
    issueKeyAction({ key, metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...over });

  test('S stars, W watches, Y copies the link and Shift-Y the branch', () => {
    expect(press('s')).toBe('star');
    expect(press('S')).toBe('star');
    expect(press('w')).toBe('watch');
    expect(press('y')).toBe('copy-link');
    expect(press('Y')).toBe('copy-branch');
  });

  test('I, either case, gives it to you or takes you off it', () => {
    expect(press('i')).toBe('assign-me');
    expect(press('I')).toBe('assign-me');
  });

  test('R, either case, answers in a comment; E edits the description', () => {
    expect(press('r')).toBe('reply');
    expect(press('R')).toBe('reply');
    expect(press('e')).toBe('edit-description');
    expect(press('E')).toBe('edit-description');
    expect(press('r', { metaKey: true })).toBeNull();
  });

  test('B, either case, goes to what it waits on', () => {
    expect(press('b')).toBe('blocked-by');
    expect(press('B')).toBe('blocked-by');
    expect(press('b', { ctrlKey: true })).toBeNull();
  });

  test('L, either case, opens its labels', () => {
    expect(press('l')).toBe('labels');
    expect(press('L')).toBe('labels');
    expect(press('l', { metaKey: true })).toBeNull();
  });

  test('with Command, Ctrl or Alt, held down, or another key: nothing', () => {
    expect(press('s', { metaKey: true })).toBeNull();
    expect(press('w', { ctrlKey: true })).toBeNull();
    expect(press('y', { altKey: true })).toBeNull();
    expect(press('s', { repeat: true })).toBeNull();
    expect(press('x')).toBeNull();
  });

  test('the ? list names a key for each of them, and each key does what it says', () => {
    const named = ISSUE_PAGE_SHORTCUTS.map((shortcut) => shortcut.keys.at(-1));
    expect(named).toEqual(['S', 'W', 'I', '1', 'L', 'Y', 'Y', 'R', 'E', 'B']);
    expect(
      ISSUE_PAGE_SHORTCUTS.map((s) =>
        s.keys.includes('Shift') ? press('Y') : press(s.keys[0]!.toLowerCase()),
      ),
    ).toEqual([
      'star',
      'watch',
      'assign-me',
      'priority',
      'labels',
      'copy-link',
      'copy-branch',
      'reply',
      'edit-description',
      'blocked-by',
    ]);
  });
});

describe('P, then a number, sets the issue’s priority', () => {
  const key = (k: string) => ({
    key: k,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    repeat: false,
  });

  test('P waits; then 1 is urgent and 0 none; a number without P is nothing', () => {
    expect(issueKeyOutcome(key('p'), false)).toEqual({ kind: 'wait' });
    expect(issueKeyOutcome(key('1'), true)).toEqual({ kind: 'priority', priority: 'URGENT' });
    expect(issueKeyOutcome(key('0'), true)).toEqual({ kind: 'priority', priority: 'NONE' });
    expect(issueKeyOutcome(key('1'), false)).toBeNull();
  });

  test('another key after P is itself', () => {
    expect(issueKeyOutcome(key('s'), true)).toEqual({ kind: 'action', action: 'star' });
  });
});
