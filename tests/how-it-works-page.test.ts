import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { railShare, STOPS } from '@robis/web/features/how-it-works/path-model.ts';

/*
 * How it works: the path of one key, and the house rules for the page's
 * words, which a reviewer would otherwise have to check by eye.
 */

const ROOT = resolve(import.meta.dir, '..');
const FOLDER = join(ROOT, 'frontend/features/how-it-works');
const FILES = [
  join(ROOT, 'frontend/app/how-it-works/page.tsx'),
  ...readdirSync(FOLDER).map((name) => join(FOLDER, name)),
];

describe('the path of one key', () => {
  test('has five stops, from the key to a teammate', () => {
    expect(STOPS.map((stop) => stop.id)).toEqual(['key', 'local', 'outbox', 'server', 'teammate']);
  });

  test('the token runs from one end of the rail to the other', () => {
    expect(railShare(0)).toBe(0);
    expect(railShare(2)).toBe(0.5);
    expect(railShare(STOPS.length - 1)).toBe(1);
    expect(railShare(99)).toBe(1);
    expect(railShare(-3)).toBe(0);
  });
});

describe("the page's words", () => {
  test('use no em or en dashes', () => {
    const found = FILES.filter((file) => /[–—]/.test(readFileSync(file, 'utf8')));
    expect(found).toEqual([]);
  });

  test('make no promise of security, compliance or guarantees', () => {
    const found = FILES.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\b(secure|compliant|guarantee[ds]?)\b/gi)].map(
        (match) => `${file}: ${match[0]}`,
      ),
    );
    expect(found).toEqual([]);
  });

  test('stay within the size the repository keeps files to', () => {
    const long = FILES.filter((file) => readFileSync(file, 'utf8').split('\n').length > 400);
    expect(long).toEqual([]);
  });
});
