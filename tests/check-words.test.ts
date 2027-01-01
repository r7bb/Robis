import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '@robis/api/validate';
import { checkWords } from '@robis/web/lib/check-words.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { genericRefusalWords } from '@robis/web/lib/refusal-words.ts';
import { z } from 'zod';

/**
 * The API's input checks answer in plain English sentences, one per
 * problem. A Spanish reader gets each again in Spanish with the field's
 * name kept. The server's real sentences are made here, by putting bad
 * input through its checks, so a reworded check fails this test until
 * the app's words follow.
 */
function serverWords(schema: z.ZodType, input: unknown): string {
  try {
    parse(schema, input);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected the input to be refused');
}

const BAD: readonly [string, z.ZodType, unknown][] = [
  ['tooLong', z.object({ title: z.string().max(2) }), { title: 'long' }],
  ['tooMany', z.object({ labels: z.array(z.string()).max(1) }), { labels: ['a', 'b'] }],
  ['tooLarge', z.object({ points: z.number().max(5) }), { points: 6 }],
  ['lessThan', z.object({ points: z.number().lt(5) }), { points: 5 }],
  ['needed', z.object({ title: z.string() }), {}],
  ['tooShort', z.object({ note: z.string().min(3) }), { note: 'a' }],
  ['atLeastOne', z.object({ labels: z.array(z.string()).min(1) }), { labels: [] }],
  ['atLeast', z.object({ labels: z.array(z.string()).min(2) }), { labels: ['a'] }],
  ['moreThan', z.object({ points: z.number().gt(0) }), { points: 0 }],
  ['tooSmall', z.object({ points: z.number().min(1) }), { points: 0 }],
  ['wholeNumber', z.object({ points: z.number().int() }), { points: 1.5 }],
  ['number', z.object({ points: z.number() }), { points: 'x' }],
  ['text', z.object({ title: z.string() }), { title: 1 }],
  ['trueOrFalse', z.object({ done: z.boolean() }), { done: 'x' }],
  ['list', z.object({ labels: z.array(z.string()) }), { labels: 'x' }],
  ['email', z.object({ email: z.email() }), { email: 'x' }],
  ['url', z.object({ link: z.url() }), { link: 'x' }],
  ['id', z.object({ id: z.uuid() }), { id: 'x' }],
  ['date', z.object({ day: z.iso.date() }), { day: 'x' }],
  ['dateTime', z.object({ at: z.iso.datetime() }), { at: 'x' }],
  ['time', z.object({ at: z.iso.time() }), { at: 'x' }],
  ['form', z.object({ code: z.string().regex(/^\d+$/) }), { code: 'x' }],
  ['oneOf', z.object({ kind: z.enum(['bug', 'task']) }), { kind: 'x' }],
  ['multipleOf', z.object({ points: z.number().multipleOf(5) }), { points: 3 }],
  ['notValid', z.object({ value: z.union([z.string(), z.number()]) }), { value: true }],
  ['unknownFields', z.object({}).strict(), { colour: 'red' }],
];

const PROBLEMS = Object.keys(en).filter(
  (key) =>
    key.startsWith('refusal.check.') &&
    key !== 'refusal.check.sentence' &&
    key !== 'refusal.check.theRequest',
);

describe('the checks’ sentences', () => {
  test('are each made by the server, and none is missing', () => {
    expect(BAD.map(([which]) => `refusal.check.${which}`).sort()).toEqual([...PROBLEMS].sort());
  });

  test.each(BAD)('%s reads back in Spanish with the same problem', (which, schema, input) => {
    const sent = serverWords(schema, input);
    const spanish = checkWords('es', sent);
    const key = `refusal.check.${which}` as keyof typeof es;
    const problem = es[key].replace(/\{\w+\}/g, '');
    expect(spanish).not.toBeNull();
    for (const part of problem
      .split(/\s*\{?\s*/)
      .filter(Boolean)
      .slice(0, 2)) {
      expect(spanish).toContain(part);
    }
  });

  test('names a known field in Spanish, keeps the rest and the numbers, and says each problem in turn', () => {
    const schema = z.object({ title: z.string().max(200), points: z.number() });
    const sent = serverWords(schema, { title: 'x'.repeat(201), points: 'x' });
    expect(sent).toBe('Title is too long: at most 200 characters. Points must be a number.');
    expect(checkWords('es', sent)).toBe(
      'Título: demasiado largo, como máximo 200 caracteres. Points: debe ser un número.',
    );
  });

  test('says the request in Spanish when no field is named', () => {
    const sent = serverWords(z.object({}).strict(), { colour: 'red' });
    expect(checkWords('es', sent)).toBe('La solicitud: tiene campos que Robis no conoce: colour.');
  });

  test('says where a field sits in a list, naming a known list in Spanish', () => {
    const schema = z.object({ items: z.array(z.object({ title: z.string().max(2) })) });
    const sent = serverWords(schema, { items: [{ title: 'long' }] });
    expect(checkWords('es', sent)).toBe(
      'Título (en elementos 1): demasiado largo, como máximo 2 caracteres.',
    );
    const known = z.object({ issues: z.array(z.object({ dueOn: z.string() })) });
    expect(checkWords('es', serverWords(known, { issues: [{}] }))).toBe(
      'Fecha de vencimiento (en tareas 1): es obligatorio.',
    );
  });

  test('keeps the server’s words whole when any part is a sentence it does not know', () => {
    const schema = z.object({
      name: z.string().min(1, 'Something only this check says'),
      points: z.number(),
    });
    expect(checkWords('es', serverWords(schema, { name: '', points: 'x' }))).toBeNull();
  });

  test('is used for validation_failed in Spanish, and never in English', () => {
    const sent = 'Title is needed.';
    expect(genericRefusalWords('es', 'validation_failed', sent)).toBe('Título: es obligatorio.');
    expect(genericRefusalWords('en', 'validation_failed', sent)).toBeNull();
    expect(genericRefusalWords('es', 'validation_failed', 'Something else')).toBeNull();
  });
});

/**
 * A field's Spanish name (`refusal.field.<key>`) is found by the English
 * name the server writes for that key, so each English name must be
 * exactly what `parse` says, and each key one a check really uses.
 */
const FIELDS = Object.entries(en)
  .filter(([key]) => key.startsWith('refusal.field.'))
  .map(([key, value]) => [key.slice('refusal.field.'.length), value] as const);

describe('the fields’ names', () => {
  test('there are some', () => {
    expect(FIELDS.length).toBeGreaterThan(20);
  });

  test.each(FIELDS)('%s is named as the server names it, and used by a check', (key, name) => {
    expect(serverWords(z.object({ [key]: z.string() }), {})).toBe(`${name} is needed.`);
    expect(SOURCE).toContain(`${key}: z.`);
  });
});

/**
 * A check's own message ("Name the agent") is kept with its Spanish by
 * its words (`refusal.own.<which>`). Each must be words a check in the
 * contracts or the API really sets, so a reworded one fails here.
 */
const OWN = Object.entries(en).filter(([key]) => key.startsWith('refusal.own.'));

function sourceText(dir: string): string {
  return readdirSync(dir)
    .flatMap((entry) => {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) return [sourceText(path)];
      return entry.endsWith('.ts') ? [readFileSync(path, 'utf8')] : [];
    })
    .join('\n');
}

const SOURCE = ['shared/contracts/src', 'backend/api/src']
  .map((dir) => sourceText(join(import.meta.dir, '..', dir)))
  .join('\n');

describe('a check’s own messages', () => {
  test('are kept for the checks that set them', () => {
    expect(OWN.length).toBeGreaterThan(100);
  });

  test('are each words a check sets, as written or with a lower-case start', () => {
    const unsent = OWN.filter(([, words]) => {
      const lower = words.charAt(0).toLowerCase() + words.slice(1);
      return !SOURCE.includes(`'${words}'`) && !SOURCE.includes(`'${lower}'`);
    });
    expect(unsent.map(([key]) => key)).toEqual([]);
  });

  test('have Spanish of their own, opening with a capital and no full stop', () => {
    const wrong = OWN.filter(([key, words]) => {
      const spanish = es[key as keyof typeof es];
      return spanish === words || !/^[A-ZÁÉÍÓÚÑ¿¡]/.test(spanish) || spanish.endsWith('.');
    });
    expect(wrong.map(([key]) => key)).toEqual([]);
  });

  test('read back in Spanish from the server, among field sentences too', () => {
    const schema = z.object({
      name: z.string().min(1, 'Name the agent'),
      title: z.string().regex(/^\S/, 'a title is one line of text'),
      points: z.number(),
    });
    const sent = serverWords(schema, { name: '', title: ' x', points: 'x' });
    expect(sent).toBe('Name the agent. A title is one line of text. Points must be a number.');
    expect(checkWords('es', sent)).toBe(
      `${es['refusal.own.nameTheAgent']}. ${es['refusal.own.aTitleIsOneLineOfText']}. Points: debe ser un número.`,
    );
  });
});
