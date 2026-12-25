import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * On a wide screen the Meetings page's two actions sit side by side at
 * their own width, not as two bars across the whole page; on a phone they
 * still fill the width, easy to tap.
 */
const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');
const panel = read('features/meetings/meetings-panel.tsx');
const importer = read('features/meetings/import-calendar.tsx');

describe('the Meetings page actions', () => {
  test('sit in one row from small screens up', () => {
    expect(panel).toContain('className="flex flex-col gap-2 sm:flex-row sm:items-start"');
  });

  test('Schedule a meeting is its own width from small screens up', () => {
    expect(panel).toMatch(/<Button\s+variant="primary"\s+className="w-full sm:w-auto"/);
  });

  test('the import button is its own width from small screens up', () => {
    expect(importer).toContain(
      'className="w-full rounded-md border border-line bg-raised px-3 py-1.5',
    );
    expect(importer).toMatch(/sm:w-auto/);
  });
});

describe('the import button lines up with Schedule a meeting', () => {
  test('its hidden file input comes after it, so no gap is added above the button', () => {
    expect(importer.indexOf('type="file"')).toBeGreaterThan(
      importer.indexOf('Import from an .ics file'),
    );
  });
});
