import { describe, expect, test } from 'bun:test';
import {
  columnTemplate,
  readFolded,
  toggleFolded,
} from '@robis/web/features/board/folded-columns.ts';

describe('folding a board column', () => {
  test('folding adds it, folding again takes it back, the list given left as it was', () => {
    const before = ['DONE'] as const;
    expect(toggleFolded(before, 'IN_REVIEW')).toEqual(['DONE', 'IN_REVIEW']);
    expect(toggleFolded(before, 'DONE')).toEqual([]);
    expect(before).toEqual(['DONE']);
  });

  test('the columns’ widths: a folded one slim, the rest sharing the room', () => {
    expect(columnTemplate(['TODO', 'IN_PROGRESS', 'DONE'], ['DONE'])).toBe(
      'minmax(11.5rem, 1fr) minmax(11.5rem, 1fr) 3rem',
    );
    expect(columnTemplate(['TODO'], [])).toBe('minmax(11.5rem, 1fr)');
  });

  test('what was kept is read back only as known columns; anything else is nothing', () => {
    expect(readFolded('["DONE","IN_REVIEW"]')).toEqual(['DONE', 'IN_REVIEW']);
    expect(readFolded('["DONE","NOT_A_COLUMN",3]')).toEqual(['DONE']);
    expect(readFolded('not json')).toEqual([]);
    expect(readFolded(null)).toEqual([]);
    expect(readFolded('{"a":1}')).toEqual([]);
  });
});
