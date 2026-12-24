import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// An empty date field said "mm/dd/yyyy" in Chrome and Firefox: the
// browser's own empty field. The shared field (components/ui/worded-date.tsx)
// says what the day is for instead, faintly, until the field is used.
const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');
const worded = read('components/ui/worded-date.tsx');
const due = read('features/issues/due-field.tsx');
const releases = read('features/releases/releases-view.tsx');

describe('a date field with no day yet', () => {
  test('hides the browser placeholder only while empty and not in use', () => {
    expect(worded).toMatch(/value \? '' : 'text-transparent focus:text-faint'/);
  });

  test('the words are for the eye only and never block the field', () => {
    const words = worded.slice(worded.lastIndexOf('<span', worded.indexOf('{words}')));
    const tag = words.slice(0, words.indexOf('>'));
    expect(tag).toContain('aria-hidden="true"');
    expect(tag).toContain('pointer-events-none');
    expect(tag).toMatch(/group-focus-within\/date:hidden/);
  });
});

describe('where it is used', () => {
  test('an issue with no due day says so', () => {
    expect(due).toContain('<WordedDate');
    expect(due).toContain('words="No due day"');
    expect(due).not.toContain('type="date"');
  });

  test('planning or moving a release says what the day is for', () => {
    expect(releases).toContain("const AIM_WORDS = 'Aim for a day';");
    expect(releases.match(/<WordedDate/g)?.length).toBe(2);
    expect(releases.match(/words=\{AIM_WORDS\}/g)?.length).toBe(2);
    expect(releases).not.toContain('type="date"');
  });
});
