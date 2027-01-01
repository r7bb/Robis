import type { z } from 'zod';
import { ApiError } from './errors.ts';

type RawIssue = z.core.$ZodRawIssue;

/** Marks a message written here, so `parse` knows to put the field's name in front of it. */
const PLAIN = '\u0001';

const FORMATS: Readonly<Record<string, string>> = {
  email: 'must be an email address',
  url: 'must be a web address',
  uuid: 'must be an id',
  guid: 'must be an id',
  date: 'must be a date, like 2027-01-31',
  datetime: 'must be a date and time',
  time: 'must be a time, like 09:30',
};

const TYPES: Readonly<Record<string, string>> = {
  int: 'must be a whole number',
  safeint: 'must be a whole number',
  number: 'must be a number',
  string: 'must be text',
  boolean: 'must be true or false',
  array: 'must be a list',
};

function tooBig(issue: Extract<RawIssue, { code: 'too_big' }>): string | undefined {
  const most = String(issue.maximum);
  if (issue.origin === 'string') return `is too long: at most ${most} characters`;
  if (issue.origin === 'array' || issue.origin === 'set') return `has too many: at most ${most}`;
  if (issue.origin === 'number' || issue.origin === 'int') {
    return issue.inclusive === false
      ? `must be less than ${most}`
      : `is too large: at most ${most}`;
  }
  return undefined;
}

function tooSmall(issue: Extract<RawIssue, { code: 'too_small' }>): string | undefined {
  const least = Number(issue.minimum);
  if (issue.origin === 'string') {
    return least <= 1 ? 'is needed' : `is too short: at least ${least} characters`;
  }
  if (issue.origin === 'array' || issue.origin === 'set') {
    return least <= 1 ? 'needs at least one' : `needs at least ${least}`;
  }
  if (issue.origin === 'number' || issue.origin === 'int') {
    return issue.inclusive === false
      ? `must be more than ${least}`
      : `is too small: at least ${least}`;
  }
  return undefined;
}

/**
 * What is wrong with a field, as the end of a sentence that starts with
 * its name ("is too long: at most 200 characters"); undefined keeps the
 * checker's own words. A schema's own message never reaches here.
 */
function plainProblem(issue: RawIssue): string | undefined {
  switch (issue.code) {
    case 'too_big':
      return tooBig(issue);
    case 'too_small':
      return tooSmall(issue);
    case 'invalid_type':
      return issue.input === undefined ? 'is needed' : TYPES[issue.expected];
    case 'invalid_format':
      return FORMATS[issue.format] ?? 'is not in the right form';
    case 'invalid_value':
      return `must be one of ${issue.values.map(String).join(', ')}`;
    case 'not_multiple_of':
      return `must be a multiple of ${issue.divisor}`;
    case 'unrecognized_keys':
      return `has fields Robis does not know: ${issue.keys.join(', ')}`;
    default:
      return undefined;
  }
}

function plainMessages(issue: RawIssue): string | undefined {
  const problem = plainProblem(issue);
  return problem === undefined ? undefined : `${PLAIN}${problem}`;
}

/** "dueDate" as "due date". */
function words(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
}

/** The last place in a path that holds a part of one kind, or -1. */
function lastOf(
  path: readonly PropertyKey[],
  kind: 'string' | 'number',
  before = path.length,
): number {
  for (let at = before - 1; at >= 0; at -= 1) {
    if (typeof path[at] === kind) return at;
  }
  return -1;
}

/** The field a problem is about, as the start of a sentence: "Title (in items 2)", or "The request". */
function subject(path: readonly PropertyKey[]): string {
  const at = lastOf(path, 'string');
  const name = at === -1 ? '' : words(String(path[at]));
  const index = lastOf(path, 'number', Math.max(at, 0));
  const position = index === -1 ? null : Number(path[index]) + 1;
  const parent =
    index > 0 && typeof path[index - 1] === 'string' ? words(String(path[index - 1])) : '';
  const within = position === null ? '' : ` (in ${parent ? `${parent} ` : ''}${position})`;
  const said = name ? `${name}${within}` : 'the request';
  return said.charAt(0).toUpperCase() + said.slice(1);
}

function sentence(issue: z.core.$ZodIssue): string {
  if (issue.message.startsWith(PLAIN)) {
    return `${subject(issue.path)} ${issue.message.slice(PLAIN.length)}.`;
  }
  return `${issue.path.join('.') || 'body'}: ${issue.message}`;
}

/** Sentences one after the other; a schema's own words, which may end bare, are followed by a semicolon. */
function joined(said: readonly string[]): string {
  return said.reduce(
    (all, next) => (all ? `${all}${all.endsWith('.') ? ' ' : '; '}${next}` : next),
    '',
  );
}

/**
 * Parse untrusted input, converting a Zod failure into a 400 that names the
 * offending fields in plain sentences ("Title is too long: at most 200
 * characters."). A message the schema sets itself is kept as written, with
 * the field's path in front. Handlers get a fully typed value and never see
 * `unknown`.
 */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input, { error: plainMessages });

  if (!result.success) {
    throw ApiError.badRequest(joined(result.error.issues.map(sentence)), 'validation_failed');
  }

  return result.data;
}
