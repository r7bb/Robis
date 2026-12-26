import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

const DAY_MS = 86_400_000;

/** How long a proposal still waits: "Lapses within a day", "Lapses in 3 days". */
export function lapsesLine(
  expiresAt: string | Date,
  now: number = Date.now(),
  locale: Locale = 'en',
): string {
  const days = Math.ceil((new Date(expiresAt).getTime() - now) / DAY_MS);
  if (days <= 1) return translate(locale, 'proposal.lapsesSoon');
  return translatePlural(locale, 'proposal.lapsesIn', days);
}
