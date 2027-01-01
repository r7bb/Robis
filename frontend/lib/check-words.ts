/**
 * What the API's input checks say is wrong (backend/api/src/validate.ts),
 * in the reader's language. The server writes one sentence per problem,
 * "<field> <problem>.", one after the other; each problem's English is kept
 * in the app's tables (`refusal.check.<which>`), so a sentence is read back
 * by its problem and said again with the field's name kept as sent. If any
 * part is not one of those sentences (a check's own message, say), the
 * server's words are kept whole. No React here.
 */

import type { Locale } from './i18n/locales.ts';
import { en, type MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';

const PREFIX = 'refusal.check.';
const SENTENCE: MessageKey = 'refusal.check.sentence';
const THE_REQUEST: MessageKey = 'refusal.check.theRequest';

type Problem = { readonly key: MessageKey; readonly pattern: RegExp };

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
  problems ??= (Object.keys(en) as MessageKey[])
    .filter((key) => key.startsWith(PREFIX) && key !== SENTENCE && key !== THE_REQUEST)
    .map((key) => ({ key, pattern: problemPattern(en[key]) }));
  return problems;
}

/** The first sentence of what is left, read back, or null when it is not one of the checks'. */
function firstSentence(
  rest: string,
): { readonly key: MessageKey; readonly match: RegExpExecArray } | null {
  for (const { key, pattern } of knownProblems()) {
    const match = pattern.exec(rest);
    if (match) return { key, match };
  }
  return null;
}

/** The checks' sentences in the reader's language, or null to keep the server's words. */
export function checkWords(locale: Locale, message: string): string | null {
  const said: string[] = [];
  let rest = message.trim();
  while (rest) {
    const found = firstSentence(rest);
    if (!found) return null;
    const { field = '', ...vars } = found.match.groups ?? {};
    const name = field === en[THE_REQUEST] ? translate(locale, THE_REQUEST) : field;
    said.push(
      translate(locale, SENTENCE, { field: name, problem: translate(locale, found.key, vars) }),
    );
    rest = rest.slice(found.match[0].length);
  }
  return said.length ? said.join(' ') : null;
}
