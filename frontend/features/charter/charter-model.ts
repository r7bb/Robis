import { type CharterStanding, charterStanding } from '@robis/shared';
import { LOCALES, type Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The team charter bar's reading of who stands where (D4), and the words
 * of the ready made Team charter template. No React here.
 */

export type CharterPerson = {
  userId: string;
  name: string;
  agreedAt: string | Date | null;
  agreedVersion: string | null;
};

export type CharterReading = {
  /** Agreed to the words as they read now, by name. */
  agreed: CharterPerson[];
  /** Not agreed to them: never, or to words that have changed since. */
  waiting: (CharterPerson & { changed: boolean })[];
  /** Where the reader stands; null when they are not asked (a guest, an agent). */
  mine: CharterStanding | null;
  /** When the reader last agreed, to these words or earlier ones. */
  myAgreedAt: string | Date | null;
};

/**
 * Who has agreed to the charter as it reads in front of the reader, and
 * who has not yet. `version` is the words on the page (worked out from the
 * live text), so a change shows here as it is typed, before the server's
 * notice goes out.
 */
export function readCharter(
  people: readonly CharterPerson[],
  version: string,
  me: string | null,
): CharterReading {
  const agreed: CharterPerson[] = [];
  const waiting: (CharterPerson & { changed: boolean })[] = [];
  for (const person of people) {
    const standing = charterStanding(person.agreedVersion, version);
    if (standing === 'agreed') agreed.push(person);
    else waiting.push({ ...person, changed: standing === 'changed' });
  }
  const mine = people.find((person) => person.userId === me) ?? null;
  return {
    agreed,
    waiting,
    mine: mine ? charterStanding(mine.agreedVersion, version) : null,
    myAgreedAt: mine?.agreedAt ?? null,
  };
}

/** The sections of the ready made charter, each a heading and the question under it. */
const SECTIONS: readonly [MessageKey, MessageKey][] = [
  ['charter.template.roles', 'charter.template.rolesAsk'],
  ['charter.template.meetings', 'charter.template.meetingsAsk'],
  ['charter.template.decisions', 'charter.template.decisionsAsk'],
  ['charter.template.deadlines', 'charter.template.deadlinesAsk'],
];

/**
 * Whether a document's title already says it is the team charter, in any
 * language Robis speaks, so the page does not name it a second time with
 * a Team charter mark beside it. A charter titled anything else keeps the
 * mark, as that is the only place the page says what it is.
 */
export function titleNamesCharter(title: string | undefined): boolean {
  const said = title?.trim().toLocaleLowerCase();
  if (!said) return false;
  return LOCALES.some((locale) => translate(locale, 'charter.label').toLocaleLowerCase() === said);
}

/**
 * The Team charter template in the reader's language: a name, a line on
 * what it is for, and its text, headed the Markdown way so the document's
 * contents list finds each section. The text does not open with the name
 * as a heading: a document made from it takes the name as its title,
 * which the page already shows above the words.
 */
export function charterTemplate(locale: Locale = 'en') {
  const say = (key: MessageKey) => translate(locale, key);
  const sections = SECTIONS.map(
    ([heading, ask]) => `## ${say(heading)}\n\n${say(ask)}\n\n- \n`,
  ).join('\n');
  return {
    name: say('charter.template.name'),
    description: say('charter.template.description'),
    content: `${say('charter.template.intro')}\n\n${sections}`,
  };
}
