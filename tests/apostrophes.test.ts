import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Glob } from 'bun';

const root = join(import.meta.dir, '..', 'frontend');

/** Text between tags on one line, such as `>You’re clear<`, in every component. */
function straightInText(): string[] {
  const found: string[] = [];
  for (const file of new Glob('{features,components,app}/**/*.tsx').scanSync(root)) {
    const source = readFileSync(join(root, file), 'utf8');
    for (const match of source.matchAll(/>([^<>{}\n;=()]*[A-Za-z]'[a-z][^<>{}\n;=()]*)</g)) {
      found.push(`${file}: ${match[1]!.trim()}`);
    }
  }
  return found;
}

describe('apostrophes on screen', () => {
  test('are curly, as in the rest of the app’s words', () => {
    expect(straightInText()).toEqual([]);
  });
});
