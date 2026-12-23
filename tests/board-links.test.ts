import { describe, expect, test } from 'bun:test';
import { boardHref, importHref, planHref, triageHref } from '@robis/web/lib/links.ts';

/** A board's addresses, built in one place so every link agrees. */

describe('board links', () => {
  test('a board, its triage, its import and its planner', () => {
    expect(boardHref('w', 'p')).toBe('/workspaces/w/projects/p');
    expect(triageHref('w', 'p')).toBe('/workspaces/w/projects/p/triage');
    expect(importHref('w', 'p')).toBe('/workspaces/w/projects/p/import');
    expect(planHref('w', 'p')).toBe('/workspaces/w/projects/p/plan');
  });

  test('a filtered board keeps its filter in the address', () => {
    expect(boardHref('w', 'p', { filter: { stuck: 'yes' } })).toBe(
      '/workspaces/w/projects/p?stuck=yes',
    );
  });
});
