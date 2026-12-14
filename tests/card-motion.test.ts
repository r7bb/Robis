import { describe, expect, test } from 'bun:test';
import { finishes } from '@robis/web/features/board/card-motion.ts';

describe('a card that has just been finished', () => {
  test('is one moved into Done from anywhere else', () => {
    expect(finishes('IN_REVIEW', 'DONE')).toBe(true);
    expect(finishes('TODO', 'DONE')).toBe(true);
  });

  test('is not one reordered within Done, nor one moved anywhere else', () => {
    expect(finishes('DONE', 'DONE')).toBe(false);
    expect(finishes('TODO', 'IN_PROGRESS')).toBe(false);
    expect(finishes('DONE', 'IN_REVIEW')).toBe(false);
  });
});
