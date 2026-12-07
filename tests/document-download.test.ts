import { describe, expect, test } from 'bun:test';
import { documentFileName } from '@robis/web/features/documents/download-name.ts';

/** The file name a document downloads as. */
describe('document download name', () => {
  test('its title in plain words, as Markdown', () => {
    expect(documentFileName('Launch plan: Q1 (draft)')).toBe('launch-plan-q1-draft.md');
    expect(documentFileName('Café notes')).toBe('cafe-notes.md');
  });

  test('no usable title is simply a document', () => {
    expect(documentFileName('')).toBe('document.md');
    expect(documentFileName('???')).toBe('document.md');
    expect(documentFileName(undefined)).toBe('document.md');
  });
});
