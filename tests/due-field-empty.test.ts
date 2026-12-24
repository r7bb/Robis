import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// An issue with no due day said "mm/dd/yyyy" in Chrome and Firefox: the
// browser's own empty date field. It now says "No due day", in the same
// faint way the rail says "None" and "No labels", until the field is used.
const source = readFileSync(
  join(import.meta.dir, '../frontend/features/issues/due-field.tsx'),
  'utf8',
);

describe('an issue with no due day', () => {
  test('says so in words', () => {
    expect(source).toContain('No due day');
  });

  test('hides the browser placeholder only while empty and not in use', () => {
    expect(source).toMatch(/dueOn \? '' : 'text-transparent focus:text-faint'/);
  });

  test('the words are for the eye only and never block the field', () => {
    const words = source.slice(source.lastIndexOf('<span', source.indexOf('No due day')));
    const tag = words.slice(0, words.indexOf('>'));
    expect(tag).toContain('aria-hidden="true"');
    expect(tag).toContain('pointer-events-none');
    expect(tag).toMatch(/group-focus-within\/due:hidden/);
  });
});
