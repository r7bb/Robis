import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { matchesSearch } from '@robis/web/features/landing/whats-new-search.ts';
import { fold } from '@robis/web/lib/fold.ts';
import { Glob } from 'bun';

const root = join(import.meta.dir, '..', 'frontend');

/** Every source file whose words can reach the screen. */
function sources(): { file: string; source: string }[] {
  return [...new Glob('{features,components,app,lib}/**/*.{ts,tsx}').scanSync(root)]
    .filter((file) => !file.includes('.next'))
    .map((file) => ({ file, source: readFileSync(join(root, file), 'utf8') }));
}

/** The source without its comments, which never reach the screen. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');
}

/** Words with a straight apostrophe, such as "We'll", wherever words are written. */
function straightApostrophes(): string[] {
  const found: string[] = [];
  const places = [
    // Text between tags on one line, such as `>You’re clear<`.
    /(?<=[>])[^<>{}\n;=()]*[A-Za-z]'[a-z][^<>{}\n;=()]*(?=<)/g,
    // A double-quoted string, such as "Couldn’t check just now".
    /"[^"\n]*[A-Za-z]'[a-z][^"\n]*"/g,
    // A template string, such as `on Mia’s`.
    /`[^`\n]*[A-Za-z]'[a-z][^`\n]*`/g,
    // One escaped inside a single-quoted string, such as 'You\'re'.
    /[A-Za-z]\\'[a-z]/g,
    // An entity that draws a straight one.
    /[A-Za-z](?:&apos;|&#39;)[a-z]/g,
  ];
  for (const { file, source } of sources()) {
    const words = withoutComments(source);
    for (const place of places) {
      for (const match of words.matchAll(place)) found.push(`${file}: ${match[0].trim()}`);
    }
  }
  return found;
}

describe('apostrophes on screen', () => {
  test('are curly, as in the rest of the app’s words', () => {
    expect(straightApostrophes()).toEqual([]);
  });

  test('a straight one typed in a search still finds a curly one', () => {
    expect(fold('What’s new')).toBe(fold("What's new"));
    expect(fold('‘quoted’')).toBe(fold("'quoted'"));
    const entry = { title: 'You’re clear', brief: 'The inbox’s empty state.' };
    expect(matchesSearch(entry, "you're clear")).toBe(true);
    expect(matchesSearch(entry, "inbox's")).toBe(true);
  });
});
