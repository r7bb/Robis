import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(
  join(import.meta.dir, '../frontend/features/chat/saved-view.tsx'),
  'utf8',
).replace(/\s+/g, ' ');

describe('the Saved page with nothing saved', () => {
  test('names the empty list for what it is, under the Saved messages heading', () => {
    expect(source).toContain('No saved messages yet');
    expect(source).not.toContain('Nothing saved yet');
  });

  test('says how to save a message and how to star an issue, in plain order', () => {
    expect(source).toContain('Choose Save on a chat message to keep it here.');
    expect(source).toContain('Star an issue and it shows on this page too.');
    expect(source).not.toContain('among a chat message’s actions');
  });
});
