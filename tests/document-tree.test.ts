import { describe, expect, test } from 'bun:test';
import {
  ancestorTrail,
  canMoveInside,
  canStartInside,
  childrenOf,
  DOCUMENT_DEPTH_MAX,
  documentTree,
  wouldCycle,
} from '@robis/shared';

/**
 * The tree the document page and the rail build from the flat list: the
 * trail above a title, the pages inside, reading order with depth, and the
 * same rules for moving that the server holds.
 */

type Doc = { id: string; parentId: string | null; title: string };
const doc = (id: string, parentId: string | null = null): Doc => ({ id, parentId, title: id });

// handbook > holidays > summer, handbook > expenses, and notes on its own.
const LIST: Doc[] = [
  doc('notes'),
  doc('summer', 'holidays'),
  doc('handbook'),
  doc('expenses', 'handbook'),
  doc('holidays', 'handbook'),
];

/** A straight chain a > b > c ..., as deep as asked. */
function chain(levels: number): Doc[] {
  return Array.from({ length: levels }, (_, n) => doc(`d${n + 1}`, n === 0 ? null : `d${n}`));
}

describe('the trail above a document', () => {
  test('lists the pages it sits inside, the outermost first', () => {
    expect(ancestorTrail(LIST, 'summer').map((d) => d.id)).toEqual(['handbook', 'holidays']);
    expect(ancestorTrail(LIST, 'holidays').map((d) => d.id)).toEqual(['handbook']);
  });

  test('is empty at the top level or for a document not in the list', () => {
    expect(ancestorTrail(LIST, 'handbook')).toEqual([]);
    expect(ancestorTrail(LIST, 'missing')).toEqual([]);
  });

  test('stops at a parent missing from the list', () => {
    expect(ancestorTrail([doc('a', 'gone'), doc('b', 'a')], 'b').map((d) => d.id)).toEqual(['a']);
  });

  test('ends even when the list holds a loop', () => {
    const loop = [doc('a', 'b'), doc('b', 'a')];
    expect(ancestorTrail(loop, 'a').map((d) => d.id)).toEqual(['b']);
  });
});

describe('the pages inside a document', () => {
  test('are its direct children, in the list’s order', () => {
    expect(childrenOf(LIST, 'handbook').map((d) => d.id)).toEqual(['expenses', 'holidays']);
    expect(childrenOf(LIST, 'notes')).toEqual([]);
  });
});

describe('reading order', () => {
  test('puts each page under the one it is inside, a level in', () => {
    expect(documentTree(LIST).map(({ document, depth }) => [document.id, depth])).toEqual([
      ['notes', 0],
      ['handbook', 0],
      ['expenses', 1],
      ['holidays', 1],
      ['summer', 2],
    ]);
  });

  test('shows every document once, at the top when its parent is missing or in a loop', () => {
    const odd = [doc('orphan', 'gone'), doc('a', 'b'), doc('b', 'a')];
    const placed = documentTree(odd);
    expect(placed.map(({ document }) => document.id).sort()).toEqual(['a', 'b', 'orphan']);
    expect(placed.find(({ document }) => document.id === 'orphan')?.depth).toBe(0);
  });
});

describe('moving a document', () => {
  test('never inside itself or one of its own pages', () => {
    expect(wouldCycle(LIST, 'handbook', 'handbook')).toBe(true);
    expect(wouldCycle(LIST, 'handbook', 'summer')).toBe(true);
    expect(wouldCycle(LIST, 'holidays', 'summer')).toBe(true);
    expect(wouldCycle(LIST, 'summer', 'handbook')).toBe(false);
    expect(wouldCycle(LIST, 'notes', 'summer')).toBe(false);
    expect(canMoveInside(LIST, 'handbook', 'summer')).toBe(false);
  });

  test('to the top level is always allowed', () => {
    expect(canMoveInside(LIST, 'summer', null)).toBe(true);
  });

  test(`at most ${DOCUMENT_DEPTH_MAX} levels, counting the pages it brings`, () => {
    const levels = chain(DOCUMENT_DEPTH_MAX);
    const list = [...levels, doc('branch'), doc('leaf', 'branch'), doc('single')];
    const last = `d${DOCUMENT_DEPTH_MAX}`;
    expect(canMoveInside(list, 'single', last)).toBe(false);
    expect(canMoveInside(list, 'single', `d${DOCUMENT_DEPTH_MAX - 1}`)).toBe(true);
    expect(canMoveInside(list, 'branch', `d${DOCUMENT_DEPTH_MAX - 1}`)).toBe(false);
    expect(canMoveInside(list, 'branch', `d${DOCUMENT_DEPTH_MAX - 2}`)).toBe(true);
  });

  test('a new page starts inside anything above the last level', () => {
    const levels = chain(DOCUMENT_DEPTH_MAX);
    expect(canStartInside(levels, `d${DOCUMENT_DEPTH_MAX - 1}`)).toBe(true);
    expect(canStartInside(levels, `d${DOCUMENT_DEPTH_MAX}`)).toBe(false);
  });
});
