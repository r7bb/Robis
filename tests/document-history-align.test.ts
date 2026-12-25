import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A document's History button lines its word up with "Connected" above it:
 * its padding, there for the hover wash, is taken back by a matching margin.
 */
const history = readFileSync(
  join(import.meta.dir, '../frontend/features/documents/document-history.tsx'),
  'utf8',
);

describe('the History button', () => {
  test('takes back its padding so its word lines up with the status above', () => {
    expect(history).toContain('className="-ml-2 rounded-md px-2 py-1 text-xs text-muted');
  });
});
