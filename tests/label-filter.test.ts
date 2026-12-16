import { describe, expect, test } from 'bun:test';
import { findLabels } from '@robis/web/lib/label-filter.ts';

/** The Labels page's find box and order: what is shown, and in what order. */

const LABELS = [
  { name: 'Bug', description: 'Something is broken', issues: 3 },
  { name: 'Café', description: null, issues: 0 },
  { name: 'Design', description: 'Needs a mock first', issues: 7 },
  { name: 'Agent', description: 'Done by an agent', issues: 3 },
] as const;

describe('finding labels', () => {
  test('nothing typed shows every label, by name', () => {
    expect(findLabels(LABELS, '').map((l) => l.name)).toEqual(['Agent', 'Bug', 'Café', 'Design']);
  });

  test('every word must be in the name or the description, accents aside', () => {
    expect(findLabels(LABELS, 'cafe').map((l) => l.name)).toEqual(['Café']);
    expect(findLabels(LABELS, 'MOCK').map((l) => l.name)).toEqual(['Design']);
    expect(findLabels(LABELS, 'broken bug').map((l) => l.name)).toEqual(['Bug']);
    expect(findLabels(LABELS, 'broken design')).toEqual([]);
  });

  test('most used first, ties by name, and the list given is left as it was', () => {
    const given = [...LABELS];
    expect(findLabels(given, '', 'use').map((l) => l.name)).toEqual([
      'Design',
      'Agent',
      'Bug',
      'Café',
    ]);
    expect(given.map((l) => l.name)).toEqual(['Bug', 'Café', 'Design', 'Agent']);
  });
});
