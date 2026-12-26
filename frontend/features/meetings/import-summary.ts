import type { contracts, ResponseOf } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/** What an .ics import did (B8), as the meetings page says it. */

export type ImportResult = ResponseOf<(typeof contracts)['meetings.import']>;

const LISTED = 3;

/**
 * What happened, in one or two sentences, in the reader's language. Why an
 * event was left out comes from the server, in English.
 */
export function importSummary(result: ImportResult, locale: Locale = 'en'): string {
  const made = result.created.length;
  const first =
    made === 0
      ? translate(locale, 'meeting.importNone')
      : translatePlural(locale, 'meeting.imported', made);
  const people = result.attendeesLeftOff ? translate(locale, 'meeting.importPeople') : null;
  const list = result.skipped
    .slice(0, LISTED)
    .map((skip) => (skip.title ? `${skip.title} (${skip.reason})` : skip.reason))
    .join('; ');
  const more = result.skipped.length - LISTED;
  const left =
    result.skipped.length === 0
      ? null
      : more > 0
        ? translate(locale, 'meeting.importLeftOutMore', { list, count: more })
        : translate(locale, 'meeting.importLeftOut', { list });
  return [first, left, people].filter(Boolean).join(' ');
}
