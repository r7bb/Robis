import { describe, expect, test } from 'bun:test';
import {
  type BreakdownRow,
  barShare,
  rowName,
  rowNote,
  valueText,
} from '@robis/web/features/insights/breakdown-model.ts';

/**
 * Break it down, as the page words it: each row named for its slice, the
 * issues in none and the rest given their own names, values printed as a
 * count or a median, and bars measured against the largest.
 */

const row = (over: Partial<BreakdownRow>): BreakdownRow => ({
  bucket: 'item',
  key: 'k',
  name: 'Bug',
  issues: 3,
  value: 3,
  ...over,
});

describe('row names', () => {
  test('an item by its name, a priority by its badge, none and other by the slice', () => {
    expect(rowName(row({}), 'label', 0)).toBe('Bug');
    expect(rowName(row({ key: 'URGENT', name: null }), 'priority', 0)).toBe('Urgent');
    expect(rowName(row({ bucket: 'none', key: null, name: null }), 'priority', 0)).toBe(
      'No priority',
    );
    expect(rowName(row({ bucket: 'none', key: null, name: null }), 'label', 0)).toBe('No label');
    expect(rowName(row({ bucket: 'none', key: null, name: null }), 'assignee', 0)).toBe(
      'Unassigned',
    );
    expect(rowName(row({ bucket: 'other', key: null, name: null }), 'label', 1)).toBe(
      'Other (1 more)',
    );
  });

  test('in Spanish', () => {
    expect(rowName(row({ bucket: 'none', key: null, name: null }), 'label', 0, 'es')).toBe(
      'Sin etiqueta',
    );
    expect(rowName(row({ bucket: 'none', key: null, name: null }), 'assignee', 0, 'es')).toBe(
      'Sin asignar',
    );
    expect(rowName(row({ bucket: 'other', key: null, name: null }), 'board', 4, 'es')).toBe(
      'Otros (4 más)',
    );
  });
});

describe('values', () => {
  test('a count, a median in the unit a person would say, or too few', () => {
    expect(valueText(row({ value: 1234 }), 'open')).toBe('1,234');
    expect(valueText(row({ value: 5.5 * 86_400 }), 'cycle')).toBe('5.5 days');
    expect(valueText(row({ value: null }), 'cycle')).toBe('Too few');
  });

  test('only cycle time says how many timed issues a row is from', () => {
    expect(rowNote(row({ issues: 1 }), 'cycle')).toBe('from 1 timed issue');
    expect(rowNote(row({ issues: 12 }), 'cycle')).toBe('from 12 timed issues');
    expect(rowNote(row({}), 'done')).toBeNull();
  });
});

describe('bars', () => {
  test('against the largest, a sliver for a small one, none without a value', () => {
    const rows = [row({ value: 200 }), row({ value: 50 }), row({ value: 1 }), row({ value: null })];
    expect(rows.map((r) => barShare(r, rows))).toEqual([1, 0.25, 0.02, 0]);
  });
});
