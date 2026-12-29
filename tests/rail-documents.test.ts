import { describe, expect, test } from 'bun:test';
import { railDocuments } from '@robis/web/features/workspace/rail-documents.ts';

/**
 * The rail's Docs list: where seats are on, what a seat owns and the pages
 * inside it fold into one row, so a template's binders do not bury the
 * group's own documents; where seats are off nothing is left out.
 */

type Row = { id: string; parentId: string | null; ownerSeatId: string | null };

const doc = (id: string, parentId: string | null = null, ownerSeatId: string | null = null) =>
  ({ id, parentId, ownerSeatId }) satisfies Row;

const ids = (placed: { document: Row }[]) => placed.map(({ document }) => document.id);

describe('railDocuments', () => {
  test('folds the documents seats own, keeping the rest in their tree', () => {
    // Arrange
    const rows = [
      doc('plan'),
      doc('binder-president', null, 'president'),
      doc('notes', 'plan'),
      doc('binder-treasurer', null, 'treasurer'),
    ];

    // Act
    const { placed, folded } = railDocuments(rows, true);

    // Assert
    expect(ids(placed)).toEqual(['plan', 'notes']);
    expect([...folded].sort()).toEqual(['binder-president', 'binder-treasurer']);
  });

  test('a page inside a binder folds with it rather than rising to the top', () => {
    const rows = [
      doc('binder', null, 'president'),
      doc('budget', 'binder'),
      doc('budget-2027', 'budget'),
      doc('own'),
    ];

    const { placed, folded } = railDocuments(rows, true);

    expect(ids(placed)).toEqual(['own']);
    expect(folded.size).toBe(3);
  });

  test('a seat’s document inside an ordinary page folds, the page stays', () => {
    const rows = [doc('handbook'), doc('binder', 'handbook', 'secretary')];

    const { placed, folded } = railDocuments(rows, true);

    expect(ids(placed)).toEqual(['handbook']);
    expect([...folded]).toEqual(['binder']);
  });

  test('with seats off, every document is listed and nothing folds', () => {
    const rows = [doc('plan'), doc('binder', null, 'president'), doc('inside', 'binder')];

    const { placed, folded } = railDocuments(rows, false);

    expect(ids(placed)).toEqual(['plan', 'binder', 'inside']);
    expect(placed.find(({ document }) => document.id === 'inside')?.depth).toBe(1);
    expect(folded.size).toBe(0);
  });

  test('a loop of pages with no seat in it is listed, not folded, and ends', () => {
    const rows = [doc('a', 'b'), doc('b', 'a')];

    const { placed, folded } = railDocuments(rows, true);

    expect(ids(placed).sort()).toEqual(['a', 'b']);
    expect(folded.size).toBe(0);
  });

  test('a document whose page is not listed (a draft of someone else) is judged on its own', () => {
    const rows = [doc('child', 'missing'), doc('seat-child', 'missing', 'chair')];

    const { placed, folded } = railDocuments(rows, true);

    expect(ids(placed)).toEqual(['child']);
    expect([...folded]).toEqual(['seat-child']);
  });
});
