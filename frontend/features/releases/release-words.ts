import { dayLine } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * A release's line on the Releases page, in the reader's language: when it
 * shipped or is aimed at, and how much of it is done. Pure, so each line is
 * tested without a browser; counts stay plain, as they always were.
 */

type Dated = { shippedAt: string | null; targetOn: string | null };
type Counted = { total: number; done: number; canceled: number };

/** "Aimed at Tue 15 Dec", "Shipped Tue 15 Dec", or "No day set". */
export function whenLine(release: Dated, locale: Locale = 'en'): string {
  if (release.shippedAt) {
    return translate(locale, 'releases.shipped', { day: dayLine(release.shippedAt.slice(0, 10)) });
  }
  return release.targetOn
    ? translate(locale, 'releases.aimedAtDay', { day: dayLine(release.targetOn) })
    : translate(locale, 'releases.noDay');
}

/** "3 of 5 done", leaving out what was canceled. */
export function doneLine(release: Counted, locale: Locale = 'en'): string {
  const counted = release.total - release.canceled;
  return translatePlural(locale, 'releases.doneOf', release.done, { total: counted });
}
