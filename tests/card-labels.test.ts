import { describe, expect, test } from 'bun:test';
import { CARD_LABELS_NAMED, cardLabels } from '@robis/web/features/board/card-labels.ts';

/**
 * A card names its labels, so what a colour means is read, not guessed:
 * the first few with their names, then how many more, those named in a
 * hint. Colour is never the only sign (WCAG 1.4.1).
 */

const label = (name: string) => ({ id: name, name, colour: 'sky', description: null });

const footer = await Bun.file(
  new URL('../frontend/features/board/card-footer.tsx', import.meta.url),
).text();
const badges = await Bun.file(
  new URL('../frontend/components/ui/badges.tsx', import.meta.url),
).text();

describe('labels on a card', () => {
  test('a few are all named', () => {
    const { named, more } = cardLabels([label('Bug'), label('Copy')]);
    expect(named.map((l) => l.name)).toEqual(['Bug', 'Copy']);
    expect(more).toEqual({ count: 0, names: '' });
  });

  test('past the few, the rest are counted and named in the hint', () => {
    const many = ['Bug', 'Copy', 'Design', 'Legal', 'Phone'].map(label);
    const { named, more } = cardLabels(many);
    expect(named).toHaveLength(CARD_LABELS_NAMED);
    expect(more).toEqual({ count: 2, names: 'Legal, Phone' });
  });

  test('none: nothing to show', () => {
    expect(cardLabels([])).toEqual({ named: [], more: { count: 0, names: '' } });
  });

  test('the card prints each name beside its dot, not only for a screen reader', () => {
    expect(footer).toContain('cardLabels(');
    expect(footer).toContain('LabelTag');
    const tag = badges.slice(badges.indexOf('export function LabelTag'));
    expect(tag.slice(0, tag.indexOf('\n}\n'))).not.toContain('sr-only');
  });
});
