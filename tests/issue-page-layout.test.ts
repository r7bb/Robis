import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALWAYS_SHOWN,
  fieldKey,
  fieldRows,
  type PropertyFacts,
  propertyRows,
} from '@robis/web/features/issues/property-rows.ts';
import { relationsShown } from '@robis/web/features/issues/relations-shown.ts';

/**
 * The issue page leads with its words (UI review, finding 7): title, then
 * description, then comments; only the properties that say something
 * show, the rest behind Add property; empty relations fold into one row of
 * quiet buttons; the header is Star and one More menu.
 */

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

const FRESH: PropertyFacts = {
  typed: false,
  typeId: null,
  delegateId: null,
  estimated: false,
  cycleId: null,
  boardCycles: false,
  milestoneId: null,
  boardMilestones: false,
  releaseId: null,
  hasParent: false,
  labels: 0,
};

describe('the properties an issue shows', () => {
  test('a fresh issue: Status, Priority, Assignee and Due only', () => {
    const { shown, addable } = propertyRows(FRESH, new Set());
    expect(shown).toEqual(['status', 'priority', 'assignee', 'due']);
    expect(ALWAYS_SHOWN).toEqual(shown);
    expect(addable).toEqual(['estimate', 'release', 'partOf', 'labels']);
  });

  test('Cycle and Milestone are left out on a board with none, not said to be missing', () => {
    const { shown, addable } = propertyRows(FRESH, new Set());
    expect([...shown, ...addable]).not.toContain('cycle');
    expect([...shown, ...addable]).not.toContain('milestone');
    const planned = propertyRows({ ...FRESH, boardCycles: true, boardMilestones: true }, new Set());
    expect(planned.addable).toContain('cycle');
    expect(planned.addable).toContain('milestone');
  });

  test('a property with a value shows, in the rail’s order', () => {
    const { shown } = propertyRows(
      {
        ...FRESH,
        typed: true,
        typeId: 'bug',
        delegateId: 'agent-1',
        estimated: true,
        cycleId: 'c1',
        boardCycles: true,
        hasParent: true,
        labels: 2,
      },
      new Set(),
    );
    expect(shown).toEqual([
      'type',
      'status',
      'priority',
      'assignee',
      'delegate',
      'due',
      'estimate',
      'cycle',
      'partOf',
      'labels',
    ]);
  });

  test('one added from Add property shows, and is offered no more', () => {
    const { shown, addable } = propertyRows(FRESH, new Set(['labels']));
    expect(shown).toContain('labels');
    expect(addable).not.toContain('labels');
  });

  test('the delegate is never offered: an issue is handed to an agent from its actions', () => {
    expect(propertyRows(FRESH, new Set(['delegate'])).shown).not.toContain('delegate');
  });

  test('a board’s fields: those with a value or required show, the rest are offered', () => {
    const fields = [
      { id: 'a', required: false },
      { id: 'b', required: true },
      { id: 'c', required: false },
      { id: 'd', required: false },
      { id: 'e', required: false },
    ];
    const { shown, addable } = fieldRows(
      fields,
      { a: 'x', c: [], d: '' },
      new Set([fieldKey('e')]),
    );
    expect(shown.map((f) => f.id)).toEqual(['a', 'b', 'e']);
    expect(addable.map((f) => f.id)).toEqual(['c', 'd']);
  });
});

describe('relations on an issue', () => {
  const none = { sub: false, blocked: false, related: false, customers: false };
  const all = { sub: true, blocked: true, related: true, customers: true };

  test('all empty: one row of quiet buttons and no boxes', () => {
    expect(relationsShown({ filled: none, opened: new Set(), allowed: all })).toEqual({
      shown: [],
      closed: ['sub', 'blocked', 'related', 'customers'],
    });
  });

  test('one with something in it shows; one opened shows in place', () => {
    const { shown, closed } = relationsShown({
      filled: { ...none, related: true },
      opened: new Set(['blocked']),
      allowed: all,
    });
    expect(shown).toEqual(['blocked', 'related']);
    expect(closed).toEqual(['sub', 'customers']);
  });

  test('someone who may not add links sees only those with something in them', () => {
    expect(
      relationsShown({
        filled: { ...none, blocked: true },
        opened: new Set(['sub']),
        allowed: none,
      }),
    ).toEqual({ shown: ['blocked'], closed: [] });
  });
});

describe('the issue page’s layout', () => {
  const detail = source('frontend/features/issues/issue-detail.tsx');
  const body = detail.slice(detail.indexOf('<div className={look.layout}>'));

  test('the description comes before the properties, unless they are folded into a line', () => {
    expect(body.indexOf('{folded ? rail : null}')).toBeLessThan(body.indexOf('<Description'));
    expect(body.indexOf('<Description')).toBeLessThan(body.indexOf('{folded ? null : rail}'));
  });

  test('then the relations, then comments, before the rest', () => {
    const at = (part: string) => body.indexOf(part);
    expect(at('<IssueRelations')).toBeLessThan(at('<CommentThread'));
    expect(at('<CommentThread')).toBeLessThan(at('<TimeSpent'));
    expect(at('<CommentThread')).toBeLessThan(at('<LinkedDecisions'));
  });

  test('the header is Star, the place’s own actions, and one More menu', () => {
    const bar = detail.slice(detail.indexOf('<OverflowBar'), detail.indexOf('</OverflowBar>'));
    expect(bar).toContain('atMost={1 + actionsShown}');
    expect(bar.indexOf('<StarIssue')).toBeLessThan(bar.indexOf('{actions}'));
    expect(bar.indexOf('{actions}')).toBeLessThan(bar.indexOf('<WatchIssue'));
  });

  test('every recent part keeps a home on the page', () => {
    for (const part of [
      '<HandToAgent',
      '<HandoffStrip',
      '<LinkedDecisions',
      '<AwaitingApproval',
      '<TimeSpent',
      '<CommentThread',
      '<PropertyRail',
    ]) {
      expect(detail).toContain(part);
    }
    const rail = source('frontend/features/issues/property-rail.tsx');
    expect(rail).toContain('<IssueFields');
    expect(rail).toContain('<RemindMe');
    expect(rail).toContain('<SaveAsTemplate');
    expect(source('frontend/features/issues/issue-properties.tsx')).toContain('<TypePicker');
  });

  test('B and L still reach a relation or property that waits unseen', () => {
    expect(source('frontend/features/issues/issue-relations.tsx')).toContain(
      "useOnIssueKey('blocked-by'",
    );
    expect(source('frontend/features/issues/property-rail.tsx')).toContain(
      "useOnIssueKey('labels'",
    );
  });
});
