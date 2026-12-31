import type { Locale } from './locales.ts';
import type { MotionState } from './motions.ts';

/**
 * A consent agenda: the routine items of a meeting's agenda (last
 * minutes, reports for information, routine appointments) adopted
 * together by one motion, unless a member asks for one to be taken out
 * and discussed. Kept here so the API, the web app and the tests agree on
 * the motion's words and on when it still stands.
 */

/**
 * The states in which a consent motion no longer stands: a failed or
 * withdrawn one lets items be taken out again, and another be moved. The
 * database holds one standing motion per meeting (`motions_one_consent_agenda`).
 */
export const CONSENT_MOTION_GONE = [
  'failed',
  'withdrawn',
] as const satisfies readonly MotionState[];

/** What the motion says before its list, in the mover's language. */
const OPENING: Record<Locale, string> = {
  en: 'That the consent agenda be adopted',
  es: 'Que se aprueben los asuntos de trámite',
};

/** A title on one line, without a closing full stop or semicolon to clash with the list's own. */
function listed(title: string): string {
  return title
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;\s]+$/, '');
}

/**
 * The words of the motion to adopt the consent agenda, listing the items
 * in their order: "That the consent agenda be adopted: 1. March minutes;
 * 2. Treasurer’s report." The motion keeps them in the mover's language,
 * as a motion's words are kept once.
 */
export function consentMotionText(titles: readonly string[], locale: Locale): string {
  const items = titles.map((title, index) => `${index + 1}. ${listed(title)}`);
  return `${OPENING[locale]}: ${items.join('; ')}.`;
}
