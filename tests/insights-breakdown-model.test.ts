import { describe, expect, test } from 'bun:test';
import { breakdownOf, type SliceEntry } from '@robis/api/insights-breakdown';

/**
 * Break it down, the ranking without a database: largest first, the issues
 * in no slice kept as their own row, the tail past the top added up as
 * Other with each issue once, and cycle time's median only from enough
 * timed issues.
 */

const entry = (issueId: string, key: string | null, name: string | null = key): SliceEntry => ({
  issueId,
  key,
  name,
});

/** `n` issues in the slice `key`, their ids prefixed so slices never share one. */
const many = (key: string | null, n: number, prefix = key ?? 'none') =>
  Array.from({ length: n }, (_, i) => entry(`${prefix}-${i}`, key));

describe('counts', () => {
  test('largest first, ties by more issues then by name', () => {
    const result = breakdownOf(
      [...many('Bug', 2), ...many('Design', 5), ...many('Api', 2)],
      'open',
    );
    expect(result.rows.map((row) => [row.name, row.value])).toEqual([
      ['Design', 5],
      ['Api', 2],
      ['Bug', 2],
    ]);
    expect(result.total).toBe(9);
    expect(result.otherSlices).toBe(0);
  });

  test('an issue with two labels counts under each, once in the total', () => {
    const result = breakdownOf(
      [entry('a', 'Bug'), entry('a', 'Design'), entry('b', 'Bug'), entry('c', null)],
      'done',
    );
    expect(result.rows).toEqual([
      { bucket: 'item', key: 'Bug', name: 'Bug', issues: 2, value: 2 },
      { bucket: 'item', key: 'Design', name: 'Design', issues: 1, value: 1 },
      { bucket: 'none', key: null, name: null, issues: 1, value: 1 },
    ]);
    expect(result.total).toBe(3);
  });

  test('the same issue twice in one slice counts once', () => {
    const result = breakdownOf([entry('a', 'Bug'), entry('a', 'Bug')], 'open');
    expect(result.rows[0]!.value).toBe(1);
  });

  test('nothing to count gives no rows', () => {
    expect(breakdownOf([], 'open')).toEqual({ total: 0, otherSlices: 0, rows: [] });
  });
});

describe('the Other bucket', () => {
  test('past the top, the rest are one row at the end with each issue once', () => {
    const entries = [
      ...many('A', 5),
      ...many('B', 4),
      ...many('C', 3),
      ...many('D', 2),
      // One issue in both C-tail slices, counted once in Other.
      entry('shared', 'D'),
      entry('shared', 'E'),
    ];
    const result = breakdownOf(entries, 'open', new Map(), 2);
    expect(result.rows.map((row) => [row.bucket, row.key, row.value])).toEqual([
      ['item', 'A', 5],
      ['item', 'B', 4],
      ['other', null, 3 + 2 + 1],
    ]);
    expect(result.otherSlices).toBe(3);
    expect(result.total).toBe(15);
  });

  test('the issues in no slice are never folded away, and do not use up the top', () => {
    const entries = [...many('A', 5), ...many(null, 4), ...many('B', 3), ...many('C', 1)];
    const result = breakdownOf(entries, 'open', new Map(), 2);
    expect(result.rows.map((row) => [row.bucket, row.key, row.value])).toEqual([
      ['item', 'A', 5],
      ['none', null, 4],
      ['item', 'B', 3],
      ['other', null, 1],
    ]);
  });

  test('exactly the top many slices leaves no Other', () => {
    const result = breakdownOf([...many('A', 2), ...many('B', 1)], 'open', new Map(), 2);
    expect(result.rows.map((row) => row.bucket)).toEqual(['item', 'item']);
    expect(result.otherSlices).toBe(0);
  });

  test('twenty named by default', () => {
    const entries = Array.from({ length: 25 }, (_, i) => many(`L${i}`, 30 - i)).flat();
    const result = breakdownOf(entries, 'open');
    expect(result.rows.filter((row) => row.bucket === 'item')).toHaveLength(20);
    expect(result.rows.at(-1)).toMatchObject({ bucket: 'other', issues: 10 + 9 + 8 + 7 + 6 });
    expect(result.otherSlices).toBe(5);
  });
});

describe('cycle time', () => {
  const DAY = 86_400;
  /** `n` timed issues in `key`, taking 1 to n days. */
  const timed = (key: string, n: number) => {
    const entries = many(key, n);
    const seconds = new Map(entries.map((e, i) => [e.issueId, (i + 1) * DAY] as const));
    return { entries, seconds };
  };

  test('the median of the timed issues, untimed ones left out', () => {
    const fast = timed('Fast', 10);
    const slow = timed('Slow', 11);
    const seconds = new Map([
      ...fast.seconds,
      ...[...slow.seconds].map(([id, s]) => [id, s * 2] as const),
    ]);
    const result = breakdownOf(
      [...fast.entries, ...slow.entries, entry('untimed', 'Fast')],
      'cycle',
      seconds,
    );
    expect(result.rows.map((row) => [row.key, row.issues, row.value! / DAY])).toEqual([
      ['Slow', 11, 12],
      ['Fast', 10, 5.5],
    ]);
    expect(result.total).toBe(21);
  });

  test('below the minimum sample a row has its count and no median, ranked after', () => {
    const big = timed('Big', 10);
    const small = timed('Small', 9);
    const result = breakdownOf(
      [...small.entries, ...big.entries],
      'cycle',
      new Map([...big.seconds, ...small.seconds]),
    );
    expect(result.rows.map((row) => [row.key, row.issues, row.value === null])).toEqual([
      ['Big', 10, false],
      ['Small', 9, true],
    ]);
  });

  test('Other takes the median over its own issues', () => {
    const a = timed('A', 10);
    const b = timed('B', 6);
    const c = timed('C', 6);
    const seconds = new Map([...a.seconds, ...b.seconds, ...c.seconds]);
    const result = breakdownOf([...a.entries, ...b.entries, ...c.entries], 'cycle', seconds, 1);
    // B and C: twelve issues, 1 to 6 days twice; the middle is 3.5 days.
    expect(result.rows.at(-1)).toEqual({
      bucket: 'other',
      key: null,
      name: null,
      issues: 12,
      value: 3.5 * DAY,
    });
  });
});
