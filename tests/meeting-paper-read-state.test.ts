import { describe, expect, test } from 'bun:test';
import { paperReadState } from '@robis/api/meeting-paper-read-state';

/**
 * Whether a meeting paper's reads stand for its words as they are now: a
 * read marked for other words is stale, shown to its reader as changed and
 * left out of the count; a read kept before versions were (null) stands.
 */

const NOW = 'a'.repeat(64);
const BEFORE = 'b'.repeat(64);

describe('a paper’s reads against its words now', () => {
  test('a read of the words as they are now is yours and counts', () => {
    const reads = [{ textHash: NOW, readers: 2 }];
    expect(paperReadState(NOW, reads, NOW)).toEqual({
      readByMe: true,
      changedSinceRead: false,
      readCount: 2,
    });
  });

  test('a read of words since changed is shown as changed, not read, and drops out of the count', () => {
    const reads = [
      { textHash: BEFORE, readers: 1 },
      { textHash: NOW, readers: 3 },
    ];
    expect(paperReadState(BEFORE, reads, NOW)).toEqual({
      readByMe: false,
      changedSinceRead: true,
      readCount: 3,
    });
  });

  test('a read kept before versions were stands whatever the words, and counts', () => {
    const reads = [
      { textHash: null, readers: 2 },
      { textHash: BEFORE, readers: 1 },
    ];
    expect(paperReadState(null, reads, NOW)).toEqual({
      readByMe: true,
      changedSinceRead: false,
      readCount: 2,
    });
  });

  test('with no read of yours nothing is changed for you; others’ reads still count', () => {
    const reads = [{ textHash: NOW, readers: 1 }];
    expect(paperReadState(undefined, reads, NOW)).toEqual({
      readByMe: false,
      changedSinceRead: false,
      readCount: 1,
    });
    expect(paperReadState(undefined, [], NOW).readCount).toBe(0);
  });

  test('when the words now are not known, every read stands', () => {
    const reads = [
      { textHash: BEFORE, readers: 1 },
      { textHash: null, readers: 1 },
    ];
    expect(paperReadState(BEFORE, reads, undefined)).toEqual({
      readByMe: true,
      changedSinceRead: false,
      readCount: 2,
    });
  });
});
