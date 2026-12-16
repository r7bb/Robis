import { describe, expect, test } from 'bun:test';
import { newSince } from '@robis/web/lib/whats-new-seen.ts';

const titles = ['Newest', 'Middle', 'Older', 'Oldest'];

describe('newSince', () => {
  test('marks nothing on a first visit', () => {
    expect([...newSince(titles, null)]).toEqual([]);
  });

  test('marks the entries above the last one seen', () => {
    expect([...newSince(titles, 'Older')]).toEqual(['Newest', 'Middle']);
  });

  test('marks nothing when the newest was already seen', () => {
    expect([...newSince(titles, 'Newest')]).toEqual([]);
  });

  test('marks nothing when the last seen title is no longer there', () => {
    expect([...newSince(titles, 'Reworded since')]).toEqual([]);
  });

  test('marks nothing for an empty changelog', () => {
    expect([...newSince([], 'Older')]).toEqual([]);
  });
});
