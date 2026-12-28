import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { keepOrder, nameMatches, orderOnOpen } from '@robis/web/lib/picker-order.ts';

describe('a picker never moves a row while it is open', () => {
  test('ticked choices come first as it opens, each part in its own order', () => {
    expect(orderOnOpen(['a', 'b', 'c', 'd'], ['d', 'b'])).toEqual(['b', 'd', 'a', 'c']);
  });

  test('ticking or unticking while open leaves the order as it opened', () => {
    const opened = orderOnOpen(['a', 'b', 'c'], ['c']);
    expect(keepOrder(opened, ['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
  });

  test('a label made while open goes at the end, and one deleted goes away', () => {
    expect(keepOrder(['c', 'a', 'b'], ['a', 'b', 'c', 'new'])).toEqual(['c', 'a', 'b', 'new']);
    expect(keepOrder(['c', 'a', 'b'], ['a', 'c'])).toEqual(['c', 'a']);
  });

  test('the label picker decides the order on opening, not on every tick', () => {
    const picker = readFileSync('frontend/features/issues/label-picker.tsx', 'utf8');
    expect(picker).toContain('if (!open) order.current = null;');
    expect(picker).toContain('order.current = orderOnOpen(ids, current)');
  });
});

describe('the picker’s filter', () => {
  test('every word typed, anywhere in the name, in any case', () => {
    expect(nameMatches('Needs design', 'des')).toBe(true);
    expect(nameMatches('Needs design', 'DESIGN needs')).toBe(true);
    expect(nameMatches('Needs design', 'bug')).toBe(false);
    expect(nameMatches('Bug', '  ')).toBe(true);
  });

  test('takes focus however the picker opens', () => {
    const picker = readFileSync('frontend/features/issues/label-picker.tsx', 'utf8');
    expect(picker).toContain('input[name="label-find"]');
    expect(picker).not.toContain('focusOnOpen');
  });
});
