import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { genericRefusalWords } from '@robis/web/lib/refusal-words.ts';

/**
 * A refusal with a code of its own is put in a reader's language by its
 * code (`refusal.code.<code>`), so the English kept in the app must be the
 * very words the server sends for that code, and the server must send no
 * other words with it. This reads the API's source for every refusal and
 * checks the catalogue against it, so a reworded refusal fails here until
 * its entry (and its translation) follows.
 */
const API = join(import.meta.dir, '..', 'backend/api/src');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sources(path);
    return entry.endsWith('.ts') ? [readFileSync(path, 'utf8')] : [];
  });
}

const SOURCE = sources(API).join('\n');

/** Every code the API refuses with, and the words of each refusal with it. */
function refusals(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const add = (code: string, words: string) => {
    found.set(code, [...(found.get(code) ?? []), words]);
  };
  const helper =
    /ApiError\.(?:badRequest|conflict)\(\s*(['`])((?:(?!\1)[\s\S])*)\1\s*,\s*'([a-z_]+)'\s*\)/g;
  const direct = /new ApiError\(\s*\d+\s*,\s*'([a-z_]+)'\s*,\s*(['`])((?:(?!\2)[\s\S])*)\2/g;
  for (const match of SOURCE.matchAll(helper)) add(match[3] ?? '', match[2] ?? '');
  for (const match of SOURCE.matchAll(direct)) add(match[1] ?? '', match[3] ?? '');
  return found;
}

const PREFIX = 'refusal.code.';
const entries = Object.entries(en).filter(([key]) => key.startsWith(PREFIX));
const server = refusals();

describe('the refusal catalogue', () => {
  test('holds the refusals that always say the same', () => {
    expect(entries.length).toBeGreaterThan(200);
  });

  test('keeps each code’s words exactly as the server sends them, and only those', () => {
    const drifted = entries.flatMap(([key, words]) => {
      const sent = [...new Set(server.get(key.slice(PREFIX.length)) ?? [])];
      return sent.length === 1 && sent[0] === words ? [] : [`${key}: ${JSON.stringify(sent)}`];
    });
    expect(drifted).toEqual([]);
  });

  test('holds only codes the server uses nowhere else, where its words could differ', () => {
    const elsewhere = entries.flatMap(([key]) => {
      const code = key.slice(PREFIX.length);
      const quoted = SOURCE.match(new RegExp(`['"\`]${code}['"\`]`, 'g'))?.length ?? 0;
      return quoted === (server.get(code)?.length ?? 0) ? [] : [code];
    });
    expect(elsewhere).toEqual([]);
  });

  test('has Spanish for every entry, different from the English', () => {
    const same = entries.filter(([key, words]) => es[key as keyof typeof es] === words);
    expect(same.map(([key]) => key)).toEqual([]);
  });

  test('gives a Spanish reader the Spanish, and an English reader none', () => {
    expect(genericRefusalWords('es', 'already_member')).toBe(es['refusal.code.already_member']);
    expect(genericRefusalWords('en', 'already_member')).toBeNull();
    expect(genericRefusalWords('es', 'no_such_code')).toBeNull();
  });
});
