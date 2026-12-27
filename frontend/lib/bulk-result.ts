import type { BULK_SKIP_REASONS } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { type PluralKey, translate, translatePlural } from './i18n/translate.ts';

/**
 * What a bulk change did (C1), in plain words: how many issues changed, and
 * how many were left alone and why, so nothing is skipped silently.
 */

type Reason = (typeof BULK_SKIP_REASONS)[number];

const REASONS: Record<Reason, PluralKey> = {
  not_found: 'bulk.reason.notFound',
  forbidden: 'bulk.reason.forbidden',
  unchanged: 'bulk.reason.unchanged',
  too_many_labels: 'bulk.reason.tooManyLabels',
  field_required: 'bulk.reason.fieldRequired',
  type_not_on_board: 'bulk.reason.typeNotOnBoard',
};

type Result = { changed: readonly string[]; skipped: readonly { id: string; reason: Reason }[] };

/** "Changed 3. Left 1: already that way." in plain words. */
export function describeResult({ changed, skipped }: Result, locale: Locale = 'en'): string {
  const done = translatePlural(locale, 'bulk.changed', changed.length);
  if (skipped.length === 0) return done;
  const counts = new Map<Reason, number>();
  for (const { reason } of skipped) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  const why = [...counts]
    .map(([reason, n]) => translatePlural(locale, REASONS[reason], n))
    .join(', ');
  return translate(locale, 'bulk.left', { done, count: skipped.length, why });
}
