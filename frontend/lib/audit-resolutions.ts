/**
 * Plain-language phrasing for the trail of written resolutions
 * (organization mode), beside `audit-events.ts`, which takes these in. An
 * answer names the seat and what it said: written consent is on the
 * record, as a roll call is.
 */

import { RESOLUTION_ANSWERS, type ResolutionAnswer } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';

type Payload = Record<string, unknown>;
type Phrase = (payload: Payload, locale: Locale) => string;

const text = (payload: Payload, key: string): string | undefined =>
  typeof payload[key] === 'string' ? (payload[key] as string) : undefined;

const answerOf = (payload: Payload): ResolutionAnswer | undefined => {
  const answer = text(payload, 'answer');
  return (RESOLUTION_ANSWERS as readonly string[]).includes(answer ?? '')
    ? (answer as ResolutionAnswer)
    : undefined;
};

/** A phrase about a resolution, followed by its opening words when the entry has them. */
const about =
  (key: MessageKey, line?: (p: Payload, l: Locale) => string): Phrase =>
  (p, l) => {
    const words = text(p, 'excerpt');
    const said = line ? line(p, l) : translate(l, key);
    return words ? `${said} · ${words}` : said;
  };

const seatOf = (p: Payload, l: Locale) => text(p, 'seat') ?? translate(l, 'audit.resolution.aSeat');

const answered: Phrase = about('audit.resolution.answered', (p, l) => {
  const answer = answerOf(p);
  const seat = seatOf(p, l);
  return answer
    ? translate(l, `audit.resolution.answer.${answer}`, { seat })
    : translate(l, 'audit.resolution.answered', { seat });
});

export const RESOLUTION_PHRASES: Record<string, Phrase> = {
  'resolution.proposed': about('audit.resolution.proposed'),
  'resolution.answered': answered,
  'resolution.interest_declared': about('audit.resolution.declared', (p, l) =>
    translate(l, 'audit.resolution.declared', { seat: seatOf(p, l) }),
  ),
  'resolution.passed': about('audit.resolution.passed'),
  'resolution.failed': about('audit.resolution.failed'),
  'resolution.lapsed': about('audit.resolution.lapsed'),
  'resolution.withdrawn': about('audit.resolution.withdrawn'),
};
