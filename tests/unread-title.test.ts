import { describe, expect, test } from 'bun:test';
import { titleWithCount } from '@robis/web/lib/unread-title.ts';

/** Unread notifications in the tab's title. */
describe('unread in the title', () => {
  test('the count in front, or the bare title with none', () => {
    expect(titleWithCount('Robis', 3)).toBe('(3) Robis');
    expect(titleWithCount('Robis', 0)).toBe('Robis');
  });

  test('a count already there is replaced, never stacked, and taken off', () => {
    expect(titleWithCount('(3) Robis', 5)).toBe('(5) Robis');
    expect(titleWithCount('(99+) Robis', 2)).toBe('(2) Robis');
    expect(titleWithCount('(5) Robis', 0)).toBe('Robis');
  });

  test('past 99 it reads 99+', () => {
    expect(titleWithCount('Robis', 100)).toBe('(99+) Robis');
    expect(titleWithCount('Robis', 99)).toBe('(99) Robis');
  });

  test('brackets that are part of the title stay', () => {
    expect(titleWithCount('(Draft) Launch plan', 0)).toBe('(Draft) Launch plan');
    expect(titleWithCount('(Draft) Launch plan', 1)).toBe('(1) (Draft) Launch plan');
  });
});
