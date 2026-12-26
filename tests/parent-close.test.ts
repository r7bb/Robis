import { describe, expect, test } from 'bun:test';
import { PARENT_CLOSE_LEVELS_MAX, shouldCloseParent } from '@robis/shared';

/**
 * A board's "close the parent when every sub-issue is done": when a parent
 * moves to done by itself, as a rule on its own, with no database.
 */

describe('shouldCloseParent', () => {
  test('every sub-issue done closes an open parent', () => {
    expect(shouldCloseParent(['DONE', 'DONE'], 'IN_PROGRESS')).toBe(true);
    expect(shouldCloseParent(['DONE'], 'TODO')).toBe(true);
    expect(shouldCloseParent(['DONE'], 'IN_REVIEW')).toBe(true);
  });

  test('done and cancelled together close it, at least one done', () => {
    expect(shouldCloseParent(['DONE', 'CANCELED', 'DONE'], 'IN_PROGRESS')).toBe(true);
    expect(shouldCloseParent(['CANCELED', 'DONE'], 'TODO')).toBe(true);
  });

  test('every sub-issue cancelled leaves it open: work dropped is not work finished', () => {
    expect(shouldCloseParent(['CANCELED'], 'IN_PROGRESS')).toBe(false);
    expect(shouldCloseParent(['CANCELED', 'CANCELED'], 'TODO')).toBe(false);
  });

  test('any sub-issue still open leaves it open', () => {
    for (const open of ['TODO', 'IN_PROGRESS', 'IN_REVIEW']) {
      expect(shouldCloseParent(['DONE', open], 'IN_PROGRESS')).toBe(false);
    }
  });

  test('a parent already done or cancelled is left as it is', () => {
    expect(shouldCloseParent(['DONE'], 'DONE')).toBe(false);
    expect(shouldCloseParent(['DONE'], 'CANCELED')).toBe(false);
  });

  test('a parent with no sub-issues is left alone', () => {
    expect(shouldCloseParent([], 'IN_PROGRESS')).toBe(false);
  });

  test('closing climbs a bounded number of levels', () => {
    expect(Number.isInteger(PARENT_CLOSE_LEVELS_MAX)).toBe(true);
    expect(PARENT_CLOSE_LEVELS_MAX).toBeGreaterThanOrEqual(2);
  });
});
