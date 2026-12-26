import type { Locale } from '../../lib/i18n/locales.ts';
import { translatePlural } from '../../lib/i18n/translate.ts';

/**
 * What an import says it did, in the reader's language: "2 of 3 issues
 * added, 1 already here, 2 new labels, 5 comments." Pure, so each line is
 * tested without a browser; counts stay plain, as they always were.
 */

export type ImportCounts = {
  found: number;
  created: number;
  skipped: number;
  labelsCreated: number;
  comments: number;
};

export function importSummary(result: ImportCounts, locale: Locale = 'en'): string {
  const parts = [
    translatePlural(locale, 'importPage.added', result.found, { created: result.created }),
  ];
  if (result.skipped) parts.push(translatePlural(locale, 'importPage.alreadyHere', result.skipped));
  if (result.labelsCreated) {
    parts.push(translatePlural(locale, 'importPage.newLabels', result.labelsCreated));
  }
  if (result.comments) parts.push(translatePlural(locale, 'importPage.comments', result.comments));
  return `${parts.join(', ')}.`;
}
