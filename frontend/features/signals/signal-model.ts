import { CUSTOMERS_PER_ISSUE_MAX, RELATED_MAX } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * Signals' words, without React: how a theme's counts, customers and
 * trend read, and the quiet notes under the list on how it was grouped.
 */

type Counted = { requests: number; customers: number };
type Named = { customers: number; customerNames: readonly string[] };
type Trend = { recent: number; previous: number; rising: boolean };
type Similarity = { by: 'embeddings' | 'service-words' | 'words'; threshold: number };

/** Each issue belongs to one theme, so the one that names it is a stable key. */
export function themeKey(theme: { label: string; issues: readonly { id: string }[] }): string {
  return theme.issues[0]?.id ?? theme.label;
}

/** "5 requests from 3 customers". */
export function themeCounts(theme: Counted, locale: Locale = 'en'): string {
  const requests = translatePlural(locale, 'signals.requests', theme.requests);
  return translatePlural(locale, 'signals.counts', theme.customers, { requests });
}

/** "Acme, Globex and 3 more": the names shown, and how many are not. */
export function customersLine(theme: Named, locale: Locale = 'en'): string {
  const names = theme.customerNames.join(', ');
  const left = theme.customers - theme.customerNames.length;
  return left > 0 ? `${names} ${translatePlural(locale, 'signals.moreCustomers', left)}` : names;
}

/** The last 14 days against the 14 before, in words. */
export function trendLine(trend: Trend, locale: Locale = 'en'): string {
  return translate(locale, 'signals.trend', {
    recent: String(trend.recent),
    previous: String(trend.previous),
  });
}

/** How the titles were compared, and how alike two had to be, as a whole percentage. */
export function similarityLine(similarity: Similarity, locale: Locale = 'en'): string {
  const share = `${Math.round(similarity.threshold * 100)}%`;
  const key = similarity.by === 'embeddings' ? 'signals.byMeaning' : 'signals.byWords';
  return translate(locale, key, { share });
}

/** Said only when the list read fewer requests than there are. */
export function consideredLine(
  answer: { considered: number; total: number },
  locale: Locale = 'en',
): string | null {
  if (answer.total <= answer.considered) return null;
  return translate(locale, 'signals.considered', {
    considered: answer.considered.toLocaleString(locale),
    total: answer.total.toLocaleString(locale),
  });
}

/** What gathering a theme onto an issue did, and what it left off, if anything. */
export function gatheredLine(
  done: {
    issue: { key: string };
    customersAdded: number;
    customersSkipped: number;
    related: number;
    relatedSkipped: number;
  },
  locale: Locale = 'en',
): string {
  const said = translate(locale, 'signals.done', {
    key: done.issue.key,
    customers: translatePlural(locale, 'signals.customersAdded', done.customersAdded),
    related: translatePlural(locale, 'signals.issuesLinked', done.related),
  });
  const left = done.customersSkipped + done.relatedSkipped > 0;
  if (!left) return said;
  const limits = { customers: CUSTOMERS_PER_ISSUE_MAX, related: RELATED_MAX };
  return `${said} ${translate(locale, 'signals.leftOff', limits)}`;
}
