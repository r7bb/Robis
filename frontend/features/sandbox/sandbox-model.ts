import { formatLocale } from '../../lib/i18n/format.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * What the sandbox screens say: when a sandbox ends, in the visitor's own
 * words of time and chosen language, and what one holds and cannot do.
 */

const HOUR_MS = 3_600_000;

/** The clock each language writes a time with: 14:05 in both. */
const CLOCK = { en: 'en-GB', es: 'es-ES' } as const;

/** "at 14:05 tomorrow", "at 09:30 today", or "in a few minutes" when it is nearly over. */
export function endsAt(until: Date, now: Date): string {
  const locale = formatLocale();
  const left = until.getTime() - now.getTime();
  if (left <= 0) return translate(locale, 'sandbox.endsNow');
  if (left < HOUR_MS / 4) return translate(locale, 'sandbox.endsSoon');
  const time = until.toLocaleTimeString(CLOCK[locale], { hour: '2-digit', minute: '2-digit' });
  const sameDay = until.toDateString() === now.toDateString();
  return translate(locale, sameDay ? 'sandbox.endsToday' : 'sandbox.endsTomorrow', { time });
}

/** What a sandbox comes with, in order, for the page that starts one. */
export const SANDBOX_HOLDS = [
  'A demo workspace already in use: a board, a cycle, a release, a document, a channel and a meeting',
  'Everything you change is yours to try: move cards, write, chat, plan',
  'Nothing reaches anyone else, and no address or password is asked for',
] as const;
