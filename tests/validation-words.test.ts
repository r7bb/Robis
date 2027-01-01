import { describe, expect, test } from 'bun:test';
import { parse } from '@robis/api/validate';
import { z } from 'zod';

/**
 * A request Robis's checks turn away said so in the checker's words
 * ("title: Too big: expected string to have <=200 characters"), which is
 * what anyone saw when a form let something through. Each refusal now
 * reads as a plain sentence naming the field, and a schema's own message
 * ("Name the agent") is kept as written.
 */
type Refusal = { code: string; statusCode: number; message: string };

function refusal(schema: z.ZodType, input: unknown): Refusal {
  try {
    parse(schema, input);
  } catch (error) {
    return error as Refusal;
  }
  throw new Error('expected the input to be refused');
}

const words = (schema: z.ZodType, input: unknown) => refusal(schema, input).message;

describe('a refused request', () => {
  test('keeps its code and status', () => {
    const error = refusal(z.object({ title: z.string() }), {});
    expect(error.code).toBe('validation_failed');
    expect(error.statusCode).toBe(400);
  });

  test.each([
    [
      z.object({ title: z.string().max(200) }),
      { title: 'x'.repeat(201) },
      'Title is too long: at most 200 characters.',
    ],
    [z.object({ title: z.string().min(1) }), { title: '' }, 'Title is needed.'],
    [
      z.object({ note: z.string().min(3) }),
      { note: 'ab' },
      'Note is too short: at least 3 characters.',
    ],
    [z.object({ title: z.string() }), {}, 'Title is needed.'],
    [z.object({ dueDate: z.string() }), { dueDate: 4 }, 'Due date must be text.'],
    [z.object({ points: z.number().int() }), { points: 1.5 }, 'Points must be a whole number.'],
    [z.object({ points: z.number() }), { points: 'three' }, 'Points must be a number.'],
    [
      z.object({ points: z.number().max(100) }),
      { points: 101 },
      'Points is too large: at most 100.',
    ],
    [z.object({ points: z.number().min(0) }), { points: -1 }, 'Points is too small: at least 0.'],
    [
      z.object({ labels: z.array(z.string()).max(2) }),
      { labels: ['a', 'b', 'c'] },
      'Labels has too many: at most 2.',
    ],
    [
      z.object({ labels: z.array(z.string()).min(1) }),
      { labels: [] },
      'Labels needs at least one.',
    ],
    [z.object({ done: z.boolean() }), { done: 'yes' }, 'Done must be true or false.'],
    [
      z.object({ kind: z.enum(['bug', 'task']) }),
      { kind: 'idea' },
      'Kind must be one of bug, task.',
    ],
    [z.object({ email: z.email() }), { email: 'nope' }, 'Email must be an email address.'],
    [z.object({ link: z.url() }), { link: 'nope' }, 'Link must be a web address.'],
    [z.object({ id: z.uuid() }), { id: 'nope' }, 'Id must be an id.'],
    [
      z.object({ code: z.string().regex(/^\d+$/) }),
      { code: 'x' },
      'Code is not in the right form.',
    ],
    [
      z.object({ title: z.string() }).strict(),
      { title: 'a', colour: 'red' },
      'The request has fields Robis does not know: colour.',
    ],
    [
      z.array(z.object({ title: z.string().max(2) })),
      [{ title: 'ok' }, { title: 'long' }],
      'Title (in 2) is too long: at most 2 characters.',
    ],
    [
      z.object({ items: z.array(z.object({ title: z.string().max(2) })) }),
      { items: [{ title: 'long' }] },
      'Title (in items 1) is too long: at most 2 characters.',
    ],
  ])('%#: reads as a plain sentence', (schema, input, expected) => {
    expect(words(schema, input)).toBe(expected);
  });

  test('keeps a schema’s own message as written', () => {
    const schema = z.object({ name: z.string().trim().min(1, 'Name the agent') });
    expect(words(schema, { name: ' ' })).toBe('Name the agent.');
  });

  test('puts two problems one after the other', () => {
    const schema = z.object({ title: z.string().max(3), points: z.number() });
    expect(words(schema, { title: 'long', points: 'x' })).toBe(
      'Title is too long: at most 3 characters. Points must be a number.',
    );
  });

  test('puts a schema’s own message and a plain one apart', () => {
    const schema = z.object({ name: z.string().min(1, 'Name the agent'), points: z.number() });
    expect(words(schema, { name: '', points: 'x' })).toBe(
      'Name the agent. Points must be a number.',
    );
  });

  test('starts a schema’s own message with a capital', () => {
    const schema = z.object({ title: z.string().regex(/^\S/, 'a title is one line of text') });
    expect(words(schema, { title: ' x' })).toBe('A title is one line of text.');
  });

  test('says a problem it has no words for is not valid', () => {
    const schema = z.object({ value: z.union([z.string(), z.number()]) });
    expect(words(schema, { value: true })).toBe('Value is not valid.');
  });

  test('passes good input through untouched', () => {
    expect(parse(z.object({ title: z.string().max(5) }), { title: 'ok' })).toEqual({ title: 'ok' });
  });
});
