/**
 * What the API's input checks say is wrong (backend/api/src/validate.ts),
 * in the reader's language. The server writes one sentence per problem,
 * "<field> <problem>.", one after the other; each problem's English is kept
 * in the app's tables (`refusal.check.<which>`), so a sentence is read back
 * by its problem and said again after the field's name, in the reader's
 * language when the app knows it (`refusal.field.<key>`), else as sent. A
 * check's own message is a sentence of its own, kept whole by its words
 * (`refusal.own.<which>`). If any part is neither, the server's words are
 * kept whole. No React here.
 */

import type { Locale } from './i18n/locales.ts';
import { en, type MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';

const PREFIX = 'refusal.check.';
/** A check's own message, a whole sentence with no field's name before it. */
const OWN = 'refusal.own.';
const SENTENCE: MessageKey = 'refusal.check.sentence';
const THE_REQUEST: MessageKey = 'refusal.check.theRequest';

type Problem = { readonly key: MessageKey; readonly pattern: RegExp; readonly own: boolean };

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A field's name never runs past the end of a sentence, and holds no colon or semicolon. */
const FIELD = '(?<field>(?:(?!\\. )[^:;])+?)';

function problemPattern(words: string): RegExp {
  const problem = words
    .split(/\{(\w+)\}/)
    .map((part, index) => (index % 2 === 1 ? `(?<${part}>.+?)` : literal(part)))
    .join('');
  return new RegExp(`^${FIELD} ${problem}\\.(?: |$)`);
}

let problems: readonly Problem[] | null = null;

function knownProblems(): readonly Problem[] {
  if (problems) return problems;
  const keys = Object.keys(en) as MessageKey[];
  // A check's own sentence first: it is matched whole, so it is never read as a field's.
  problems = [
    ...keys
      .filter((key) => key.startsWith(OWN))
      .map((key) => ({ key, pattern: new RegExp(`^${literal(en[key])}\\.(?: |$)`), own: true })),
    ...keys
      .filter((key) => key.startsWith(PREFIX) && key !== SENTENCE && key !== THE_REQUEST)
      .map((key) => ({ key, pattern: problemPattern(en[key]), own: false })),
  ];
  return problems;
}

/** The first sentence of what is left, read back, or null when it is not one of the checks'. */
function firstSentence(
  rest: string,
): { readonly problem: Problem; readonly match: RegExpExecArray } | null {
  for (const problem of knownProblems()) {
    const match = problem.pattern.exec(rest);
    if (match) return { problem, match };
  }
  return null;
}

const FIELD_NAME = 'refusal.field.';

/** A field's name in the reader's language when the app knows it ("Title"), else as the server wrote it. */
function fieldName(locale: Locale, name: string): string {
  if (name === en[THE_REQUEST]) return translate(locale, THE_REQUEST);
  const wanted = name.toLowerCase();
  const key = (Object.keys(en) as MessageKey[]).find(
    (each) => each.startsWith(FIELD_NAME) && en[each].toLowerCase() === wanted,
  );
  return key ? translate(locale, key) : name;
}

/** "Title (in items 2)": the field's name, and where it sits in a list when it does. */
function subject(locale: Locale, field: string): string {
  const place = /^(?<name>.+?) \(in (?:(?<list>.+) )?(?<position>\d+)\)$/.exec(field)?.groups;
  if (!place) return fieldName(locale, field);
  const { name = '', list, position = '' } = place;
  const where = list
    ? translate(locale, 'refusal.where.list', {
        list: fieldName(locale, list).toLocaleLowerCase(locale),
        position,
      })
    : translate(locale, 'refusal.where.place', { position });
  return `${fieldName(locale, name)} (${where})`;
}

function sentence(locale: Locale, problem: Problem, match: RegExpExecArray): string {
  if (problem.own) return `${translate(locale, problem.key)}.`;
  const { field = '', ...vars } = match.groups ?? {};
  return translate(locale, SENTENCE, {
    field: subject(locale, field),
    problem: translate(locale, problem.key, vars),
  });
}

/** The checks' sentences in the reader's language, or null to keep the server's words. */
export function checkWords(locale: Locale, message: string): string | null {
  const said: string[] = [];
  let rest = message.trim();
  while (rest) {
    const found = firstSentence(rest);
    if (!found) return null;
    said.push(sentence(locale, found.problem, found.match));
    rest = rest.slice(found.match[0].length);
  }
  return said.length ? said.join(' ') : null;
}
