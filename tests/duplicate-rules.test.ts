import { describe, expect, test } from 'bun:test';
import { requestsToMove, statusAfterUnmark, statusBeforeMark } from '@robis/api/duplicate-rules';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';

/**
 * Marking an issue a duplicate, its plain parts: which customer requests
 * go to the original, where an undone duplicate goes back to, and how the
 * history reads it.
 */

describe('customer requests moved to the original', () => {
  test('each not there already, in order', () => {
    // Arrange
    const fromDuplicate = ['acme', 'globex', 'initech'];
    const onOriginal = ['globex'];

    // Act
    const moving = requestsToMove(fromDuplicate, onOriginal, 50);

    // Assert
    expect(moving).toEqual(['acme', 'initech']);
  });

  test('no more than the original has room for; the rest stay', () => {
    expect(requestsToMove(['a', 'b', 'c'], ['x', 'y'], 4)).toEqual(['a', 'b']);
    expect(requestsToMove(['a'], ['x', 'y'], 2)).toEqual([]);
    expect(requestsToMove(['a'], ['x', 'y', 'z'], 2)).toEqual([]);
  });

  test('nothing to move moves nothing', () => {
    expect(requestsToMove([], ['x'], 50)).toEqual([]);
  });
});

describe('where an issue goes once it is not a duplicate', () => {
  test('back to the status it had, if still cancelled', () => {
    expect(statusAfterUnmark('CANCELED', 'IN_PROGRESS')).toBe('IN_PROGRESS');
    expect(statusAfterUnmark('CANCELED', 'DONE')).toBe('DONE');
  });

  test('left where it is when moved since, cancelled before, or nothing known', () => {
    expect(statusAfterUnmark('TODO', 'IN_PROGRESS')).toBeNull();
    expect(statusAfterUnmark('CANCELED', 'CANCELED')).toBeNull();
    expect(statusAfterUnmark('CANCELED', null)).toBeNull();
    expect(statusAfterUnmark('CANCELED', 'SOMEWHERE')).toBeNull();
  });

  test('the status before the mark is read from its trail entry', () => {
    expect(statusBeforeMark(JSON.stringify({ key: 'WEB-4', was: 'TODO' }))).toBe('TODO');
    expect(statusBeforeMark(JSON.stringify({ key: 'WEB-4' }))).toBeNull();
    expect(statusBeforeMark('not json')).toBeNull();
    expect(statusBeforeMark(undefined)).toBeNull();
  });
});

describe('the history of a duplicate and its original', () => {
  const event = (eventType: string) => ({ eventType, from: null, to: null, fields: [] });

  test('says what was marked, from either side, in triage or not', () => {
    expect(historyLine(event('issue.marked_duplicate'))).toBe('marked it a duplicate');
    expect(historyLine(event('issue.triage_duplicate'))).toBe('marked it a duplicate');
    expect(historyLine(event('issue.unmarked_duplicate'))).toBe(
      'said it is not a duplicate after all',
    );
    expect(historyLine(event('issue.duplicate_added'))).toBe(
      'marked another issue a duplicate of this one',
    );
    expect(historyLine(event('issue.duplicate_removed'), 'es')).toBe(
      'indicó que otra tarea no es una copia de esta',
    );
  });
});
