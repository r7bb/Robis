import { describe, expect, test } from 'bun:test';
import {
  ISSUE_PAGE_SHORTCUTS,
  issueKeyAction,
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

  test('with Command, Ctrl or Alt, held down, or another key: nothing', () => {
    expect(press('s', { metaKey: true })).toBeNull();
    expect(press('w', { ctrlKey: true })).toBeNull();
    expect(press('y', { altKey: true })).toBeNull();
    expect(press('s', { repeat: true })).toBeNull();
    expect(press('x')).toBeNull();
  });

  test('the ? list names a key for each of them, and each key does what it says', () => {
    const named = ISSUE_PAGE_SHORTCUTS.map((shortcut) => shortcut.keys.at(-1));
    expect(named).toEqual(['S', 'W', 'I', 'Y', 'Y']);
    expect(
      ISSUE_PAGE_SHORTCUTS.map((s) =>
        s.keys.includes('Shift') ? press('Y') : press(s.keys[0]!.toLowerCase()),
      ),
    ).toEqual(['star', 'watch', 'assign-me', 'copy-link', 'copy-branch']);
  });
});
