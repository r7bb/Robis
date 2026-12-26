import type { Locale } from '../../lib/i18n/locales.ts';
import { counted, words } from './flow-model.ts';

/** Triage on Insights, in words: how long things waited, and what was decided. */

const HOURS_A_DAY = 24;

/** "under an hour", "5 hours", "1 day", "3 days": a wait, said roughly, in the reader's language. */
export function waitWords(hours: number, locale: Locale = 'en'): string {
  if (hours < 1) return words(locale, 'insights.underHour');
  if (hours < HOURS_A_DAY) return counted(locale, 'insights.hours', Math.round(hours));
  return counted(locale, 'insights.days', Math.round(hours / HOURS_A_DAY));
}

/** "4 accepted, 1 declined, 2 copies", leaving out what is none; "Nothing decided yet". */
export function decidedWords(
  counts: {
    accepted: number;
    declined: number;
    copies: number;
  },
  locale: Locale = 'en',
): string {
  const parts = [
    counts.accepted ? counted(locale, 'insights.triage.accepted', counts.accepted) : '',
    counts.declined ? counted(locale, 'insights.triage.declined', counts.declined) : '',
    counts.copies ? counted(locale, 'insights.triage.copies', counts.copies) : '',
  ].filter(Boolean);
  return parts.length === 0 ? words(locale, 'insights.triage.none') : parts.join(', ');
}
