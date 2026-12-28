import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { issueShape, RAIL_BESIDE_FROM } from '@robis/web/features/issues/issue-layout.ts';
import { FOLD_PROPERTIES_BELOW } from '@robis/web/features/issues/properties-summary.ts';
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

  test('stacked, the properties come before the description; beside it, after', () => {
    expect(detail).toContain("const railFirst = shape !== 'beside';");
    expect(body.indexOf('{railFirst ? rail : null}')).toBeLessThan(body.indexOf('<Description'));
    expect(body.indexOf('<Description')).toBeLessThan(body.indexOf('{railFirst ? null : rail}'));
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

describe('where the properties sit (UI review 2, finding D)', () => {
  const SIDEBAR = 224;
  const PADDING = 48;
  /** The issue page's widest, max-w-6xl less its padding. */
  const WIDEST = 1152 - PADDING;
  const room = (window: number, chat: number) =>
    Math.min(WIDEST, window - SIDEBAR - chat - PADDING);

  test('beside the open chat below a 1600 window, above the words, two to a line', () => {
    expect(issueShape(room(1440, 360))).toBe('twoUp');
    expect(issueShape(room(1599, 360))).toBe('twoUp');
    // From 1600 the panel opens wider, which leaves less room still.
    expect(issueShape(room(1600, 480))).toBe('twoUp');
  });

  test('with the chat shut on a laptop, or beside it on a wide screen, a rail beside the words', () => {
    expect(issueShape(room(1440, 0))).toBe('beside');
    expect(issueShape(room(1280, 0))).toBe('beside');
    expect(issueShape(room(1920, 480))).toBe('beside');
  });

  test('on a phone, folded into a line', () => {
    expect(issueShape(390 - 32)).toBe('folded');
    expect(issueShape(0)).toBe('folded');
  });

  test('the edges between the three', () => {
    expect(issueShape(RAIL_BESIDE_FROM)).toBe('beside');
    expect(issueShape(RAIL_BESIDE_FROM - 1)).toBe('twoUp');
    expect(issueShape(FOLD_PROPERTIES_BELOW)).toBe('twoUp');
    expect(issueShape(FOLD_PROPERTIES_BELOW - 1)).toBe('folded');
  });

  test('a list’s choice is whole on a hover where it is cut short', () => {
    expect(source('frontend/features/issues/issue-properties.tsx')).toContain(
      'title={options.find((option) => option.value === value)?.label}',
    );
    for (const picker of [
      'frontend/features/cycles/cycle-picker.tsx',
      'frontend/features/milestones/milestone-picker.tsx',
      'frontend/features/releases/release-picker.tsx',
      'frontend/features/issues/issue-tree.tsx',
      'frontend/features/issue-types/type-picker.tsx',
    ]) {
      const file = source(picker);
      const select = file.slice(file.indexOf('<select'), file.indexOf('</select>'));
      expect(select, picker).toContain('title={');
    }
  });

  test('the delegate’s name wraps rather than being cut short', () => {
    const properties = source('frontend/features/issues/issue-properties.tsx');
    expect(properties).toContain('<span className="min-w-0 break-words">{delegate}</span>');
  });
});

describe('a comment’s actions (UI review 2, finding D)', () => {
  const thread = source('frontend/components/comment-thread.tsx');
  const actions = source('frontend/components/comment-actions.tsx');
  const bar = actions.slice(actions.indexOf('<OverflowBar'), actions.indexOf('</OverflowBar>'));
  const reactions = source('frontend/components/comment-reactions.tsx');

  test('Copy text waits in More: last in the row, past how many may show', () => {
    expect(thread).toContain('<CommentActions');
    expect(bar).toContain('atMost={inRow(editable)}');
    const before = ['<CopyCommentLink', '<PinToggle', "t('comment.edit')"].map((part) =>
      bar.indexOf(part),
    );
    for (const at of before) expect(at).toBeGreaterThan(-1);
    for (const at of before) expect(at).toBeLessThan(bar.indexOf('<CopyCommentText'));
    // Only Edit shows, on your own; Copy link and Pin wait in More (UI review 3, finding 6).
    expect(actions).toMatch(
      /function inRow\(editable: boolean\): number \{\s*return editable \? 1 : 0;/,
    );
    expect(bar.indexOf("t('comment.edit')")).toBeLessThan(bar.indexOf('<CopyCommentLink'));
  });

  test('a comment header wraps on a phone instead of drawing the time over the name', () => {
    expect(thread).toContain('flex flex-wrap items-center justify-between gap-x-3 gap-y-1');
    // Grows from its own width, so it is what wraps; a zero basis never would.
    expect(thread).toContain('flex grow items-center justify-end gap-3');
    expect(thread).not.toContain('flex min-w-0 flex-1 items-center justify-end gap-3');
  });

  test('React is a face beside the actions, shown on a hover or focus, always on touch', () => {
    expect(thread).toContain('group/comment');
    expect(actions).toContain('<CommentReact ');
    expect(reactions).toContain('icon');
    for (const shown of [
      '[@media(hover:hover)]:opacity-0',
      '[@media(hover:hover)]:group-hover/comment:opacity-100',
      '[@media(hover:hover)]:group-focus-within/comment:opacity-100',
      '[@media(hover:hover)]:aria-expanded:opacity-100',
    ]) {
      expect(reactions).toContain(shown);
    }
  });

  test('the face is named, for assistive technology and on a hover', () => {
    const picker = source('frontend/components/reactions.tsx');
    expect(picker).toContain("aria-label={icon ? t('chat.addReaction') : undefined}");
    expect(picker).toContain("title={icon ? t('chat.addReaction') : undefined}");
  });
});

describe('an issue with no files (UI review 3, finding 6)', () => {
  const files = source('frontend/features/issues/attachments.tsx');

  test('shows Add file and a quiet line, not an empty dashed box', () => {
    expect(files).not.toContain('rounded-lg border border-dashed border-line px-4 py-4');
    expect(files).toContain("t('files.dropHint')");
    expect(files).toContain("t('files.addFile')");
  });

  test('still takes a drop or a paste anywhere on the page', () => {
    expect(files).toContain('useFileDrop(');
    expect(files).toContain("window.addEventListener('paste', onPaste)");
    expect(files).toContain('<DropZone shown={dragging} />');
  });
});
