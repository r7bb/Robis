/**
 * Plain-language phrasing for the trail of the register of interests,
 * beside `audit-events.ts`, which takes these in. An entry's trail names
 * its kind and never its description, which stays in the register.
 */

import { INTEREST_KINDS, type InterestKind } from '@robis/shared';
import { kindWords } from '../features/interests/interest-model.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';

type Payload = Record<string, unknown>;
type Phrase = (payload: Payload, locale: Locale) => string;

const kindOf = (payload: Payload): InterestKind | undefined =>
  (INTEREST_KINDS as readonly unknown[]).includes(payload.kind)
    ? (payload.kind as InterestKind)
    : undefined;

/** A change to an entry, followed by its kind when the trail has it. */
const entry =
  (key: MessageKey): Phrase =>
  (p, l) => {
    const kind = kindOf(p);
    const line = translate(l, key);
    return kind ? `${line} · ${kindWords(kind, l)}` : line;
  };

export const INTEREST_PHRASES: Record<string, Phrase> = {
  'interest.added': entry('audit.interest.added'),
  'interest.changed': entry('audit.interest.changed'),
  'interest.removed': entry('audit.interest.removed'),
  'interest.confirmed': (_p, l) => translate(l, 'audit.interest.confirmed'),
};
