import { describe, expect, test } from 'bun:test';
import { issueKeyAction } from '@robis/web/features/issues/issue-page-keys.ts';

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

  test('with Command, Ctrl or Alt, held down, or another key: nothing', () => {
    expect(press('s', { metaKey: true })).toBeNull();
    expect(press('w', { ctrlKey: true })).toBeNull();
    expect(press('y', { altKey: true })).toBeNull();
    expect(press('s', { repeat: true })).toBeNull();
    expect(press('x')).toBeNull();
  });
});
