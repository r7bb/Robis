import type { Locale } from '../../lib/i18n/locales.ts';
import { translatePlural } from '../../lib/i18n/translate.ts';

/**
 * The Customers page's order and words, without React: customers with the
 * most open requests first, then the most requests in all, then by name.
 */

type Counted = { id: string; name: string; openIssues: number; issues: number };

/** Most open requests first; ties by requests in all, then by name, then by id. */
export function sortCustomers<T extends Counted>(customers: readonly T[]): T[] {
  return [...customers].sort(
    (a, b) =>
      b.openIssues - a.openIssues ||
      b.issues - a.issues ||
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.id.localeCompare(b.id),
  );
}

/** How many of a customer's requests are open, of all: "2 open of 5 requests". */
export function requestCounts(customer: Counted, locale: Locale = 'en'): string {
  const open = translatePlural(locale, 'customers.open', customer.openIssues);
  return translatePlural(locale, 'customers.counts', customer.issues, { open });
}

/** What the list leaves out past what it shows, or nothing when it shows them all. */
export function moreRequests(total: number, shown: number, locale: Locale = 'en'): string | null {
  const left = total - shown;
  return left > 0 ? translatePlural(locale, 'customers.more', left) : null;
}
