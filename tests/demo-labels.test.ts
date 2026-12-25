import { describe, expect, test } from 'bun:test';
import { DEMO_ISSUE_LABELS, DEMO_WORKSPACE } from '@robis/shared';

/**
 * The demo arrives with a few labels on its issues, so a visitor sees label
 * chips on cards and can narrow the board by one. Every label an issue
 * names is one the demo makes, each name once, each with a word on what
 * it is for.
 */

describe('the demo labels', () => {
  const made = DEMO_WORKSPACE.labels;

  test('a few, each named once and described', () => {
    expect(made.length).toBeGreaterThanOrEqual(3);
    const names = made.map((label) => label.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const label of made) expect(label.description.length).toBeGreaterThan(0);
  });

  test('every label an issue carries is one the demo makes, and each is used', () => {
    const names = new Set(made.map((label) => label.name));
    const titles = new Set(DEMO_WORKSPACE.issues.map((issue) => issue.title));
    for (const { title, label } of DEMO_ISSUE_LABELS) {
      expect(titles.has(title)).toBe(true);
      expect(names.has(label)).toBe(true);
    }
    expect(new Set(DEMO_ISSUE_LABELS.map((pair) => pair.label))).toEqual(names);
  });

  test('the urgent bug carries the bug label', () => {
    const urgent = DEMO_WORKSPACE.issues.find((issue) => issue.priority === 'URGENT');
    expect(DEMO_ISSUE_LABELS).toContainEqual({ title: urgent?.title ?? '', label: 'Bug' });
  });
});
