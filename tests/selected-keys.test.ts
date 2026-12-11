import { describe, expect, test } from 'bun:test';
import { selectedAsLines } from '@robis/web/features/board/selected-keys.ts';

/** The cards picked on a board, as text to paste into chat or notes. */
describe('copying the picked cards', () => {
  test('one line each, key then title, in the board’s order', () => {
    expect(
      selectedAsLines([
        { key: 'REL-4', title: 'Fix the login' },
        { key: 'REL-9', title: 'Ship the notes' },
      ]),
    ).toBe('REL-4 Fix the login\nREL-9 Ship the notes');
  });

  test('a card with no key yet (made offline) is its title alone; line breaks in a title flatten', () => {
    expect(
      selectedAsLines([
        { key: null, title: 'Draft  ' },
        { key: 'API-2', title: 'Two\nlines' },
      ]),
    ).toBe('Draft\nAPI-2 Two lines');
  });

  test('nothing picked, nothing to copy', () => {
    expect(selectedAsLines([])).toBe('');
  });
});
