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

/**
 * A refusal whose words change with what was refused is kept as a pattern
 * (`refusal.said.<code>.<which>`), `{name}` standing for the part that
 * changes. Each pattern must fit words the server sends with its code,
 * where the server's `${…}` may stand for anything.
 */
const SAID = 'refusal.said.';
const said = Object.entries(en).filter(([key]) => key.startsWith(SAID));
const codeOf = (key: string) => key.slice(SAID.length).split('.')[0] ?? '';
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const serverPattern = (words: string) =>
  new RegExp(
    `^${words
      .split(/\$\{[^}]*\}/)
      .map(literal)
      .join('[\\s\\S]+')}$`,
  );
const changing = (words: string) => [...words.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('the refusals whose words change', () => {
  test('are kept as patterns', () => {
    expect(said.length).toBeGreaterThan(40);
  });

  test('each fits words the server sends with its code', () => {
    const unsent = said.flatMap(([key, words]) =>
      (server.get(codeOf(key)) ?? []).some((sent) => serverPattern(sent).test(words)) ? [] : [key],
    );
    expect(unsent).toEqual([]);
  });

  test('never share a code kept whole', () => {
    const both = said.filter(([key]) => Object.hasOwn(en, `${PREFIX}${codeOf(key)}`));
    expect(both.map(([key]) => key)).toEqual([]);
  });

  test('have Spanish of their own with the same changing parts', () => {
    const wrong = said.flatMap(([key, words]) => {
      const spanish = es[key as keyof typeof es];
      const same = JSON.stringify(changing(spanish)) === JSON.stringify(changing(words));
      return same && spanish !== words ? [] : [key];
    });
    expect(wrong).toEqual([]);
  });

  test.each([
    [
      'too_many_stars',
      'You can star up to 20 issues here. Unstar one to make room.',
      'Puedes marcar con estrella hasta 20 tareas aquí. Quita la estrella a una para hacer sitio.',
    ],
    [
      'bad_code',
      'That code did not work; 1 try left',
      'Ese código no funcionó; te queda 1 intento',
    ],
    [
      'bad_code',
      'That code did not work; 3 tries left',
      'Ese código no funcionó; te quedan 3 intentos',
    ],
    ['channel_exists', 'There is already a #design channel', 'Ya hay un canal #design'],
    [
      'rate_limited',
      'Too much mail for now. Try again later.',
      'Demasiado correo por ahora. Inténtalo más tarde.',
    ],
  ])('gives a Spanish reader %s as %p in Spanish', (code, words, spanish) => {
    expect(genericRefusalWords('es', code, words)).toBe(spanish);
  });

  test('tells apart the fixed sentences one code sends', () => {
    const survey = said.find(([, words]) => words === 'This survey is closed');
    const resolution = said.find(
      ([, words]) => words === 'This resolution closed at its closing time',
    );
    expect(genericRefusalWords('es', 'closed', 'This survey is closed')).toBe(
      es[survey?.[0] as keyof typeof es],
    );
    expect(genericRefusalWords('es', 'closed', 'This resolution closed at its closing time')).toBe(
      es[resolution?.[0] as keyof typeof es],
    );
    expect(es[survey?.[0] as keyof typeof es]).not.toBe(es[resolution?.[0] as keyof typeof es]);
  });

  test('keeps the server’s words for English and for words no pattern fits', () => {
    const words = 'You can star up to 20 issues here. Unstar one to make room.';
    expect(genericRefusalWords('en', 'too_many_stars', words)).toBeNull();
    expect(genericRefusalWords('es', 'too_many_stars', 'Something new')).toBeNull();
    expect(genericRefusalWords('es', 'rate_limited', 'Something new')).toBe(
      es['rateLimit.shortly'],
    );
  });
});

/**
 * A custom field's value refused says "<field>: <reason>", the reason one
 * of the sentences the fields' own parser gives (`no('…')`). The server's
 * template fits any words, so each kept reason is held to that parser.
 */
describe('a field value refused', () => {
  const parser = readFileSync(
    join(import.meta.dir, '..', 'shared/contracts/src/board-fields.ts'),
    'utf8',
  );
  const reasons = [...parser.matchAll(/\bno\(\s*(['`])((?:(?!\1).)*)\1\s*\)/g)].map((match) =>
    serverPattern(match[2] ?? ''),
  );
  const kept = said.filter(([key]) => codeOf(key) === 'bad_field_value');

  test('keeps a reason for each the parser gives', () => {
    expect(kept.length).toBe(new Set(reasons.map(String)).size);
  });

  test('keeps only reasons the parser gives', () => {
    const unknown = kept.filter(([, words]) => {
      const reason = words.replace(/^\{field\}: /, '');
      return !reasons.some((pattern) => pattern.test(reason));
    });
    expect(unknown.map(([key]) => key)).toEqual([]);
  });

  test('says the reason in Spanish with the field’s name kept', () => {
    expect(genericRefusalWords('es', 'bad_field_value', 'Estimate: Give a number')).toBe(
      'Estimate: Escribe un número',
    );
    expect(genericRefusalWords('es', 'bad_field_value', 'Due: Pick a day')).toBe(
      'Due: Elige un día',
    );
    expect(genericRefusalWords('es', 'bad_field_value', 'Notes: Keep it to 500 characters')).toBe(
      'Notes: Como máximo 500 caracteres',
    );
  });
});
