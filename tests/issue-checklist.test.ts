import { describe, expect, test } from 'bun:test';
import {
  checklistLines,
  checklistProgress,
  toggleChecklistItem,
} from '@robis/web/features/issues/checklist.ts';

/** Checklists in an issue's description, as GitHub writes them. */
describe('issue checklists', () => {
  const text = [
    'Before release:',
    '- [x] Agree the names',
    '- [ ] Write the migration',
    '  * [X] Nested, starred, capital X',
    '- [ ]',
    'Done when all are ticked.',
  ].join('\n');

  test('items and plain lines, in order; an empty item is plain text', () => {
    expect(checklistLines(text)).toEqual([
      { kind: 'text', text: 'Before release:' },
      { kind: 'item', index: 0, done: true, text: 'Agree the names', indent: 0 },
      { kind: 'item', index: 1, done: false, text: 'Write the migration', indent: 0 },
      { kind: 'item', index: 2, done: true, text: 'Nested, starred, capital X', indent: 2 },
      { kind: 'text', text: '- [ ]' },
      { kind: 'text', text: 'Done when all are ticked.' },
    ]);
  });

  test('progress: ticked of all, or none for a description without a list', () => {
    expect(checklistProgress(text)).toEqual({ done: 2, total: 3 });
    expect(checklistProgress('Just words')).toBeNull();
    expect(checklistProgress(null)).toBeNull();
    expect(checklistProgress('')).toBeNull();
  });

  test('ticking one changes only its mark, everything else as written', () => {
    const ticked = toggleChecklistItem(text, 1);
    expect(ticked).toBe(text.replace('- [ ] Write the migration', '- [x] Write the migration'));
    expect(toggleChecklistItem(ticked, 1)).toBe(text);
    expect(toggleChecklistItem(text, 2)).toContain('  * [ ] Nested, starred, capital X');
  });

  test('an index past the list changes nothing', () => {
    expect(toggleChecklistItem(text, 9)).toBe(text);
  });
});
