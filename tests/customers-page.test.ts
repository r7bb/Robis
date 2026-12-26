import { describe, expect, test } from 'bun:test';
import { boardFilterSchema } from '@robis/shared';
import {
  moreRequests,
  requestCounts,
  sortCustomers,
} from '@robis/web/features/customers/customer-model.ts';
import {
  filterFromParams,
  filterToQuery,
  matchesFilter,
  withField,
} from '@robis/web/lib/board-filter.ts';
import { sortCards, sortFromParams } from '@robis/web/lib/board-sort.ts';

/**
 * The Customers page and the board's customer filter and order: customers
 * with the most open requests first, their counts in words in both
 * languages, a board narrowed to one customer's issues (kept in the
 * address), and a board ordered by how many customers asked.
 */

const ACME = '00000000-0000-4000-8000-00000000000a';
const GLOBEX = '00000000-0000-4000-8000-00000000000b';

const customer = (id: string, name: string, openIssues: number, issues: number) => ({
  id,
  name,
  openIssues,
  issues,
});

describe('the Customers page', () => {
  test('most open requests first, then most in all, then by name whatever its case', () => {
    const given = [
      customer('1', 'umbrella', 0, 4),
      customer('2', 'Acme', 2, 3),
      customer('3', 'Globex', 2, 5),
      customer('4', 'banana Co', 0, 4),
      customer('5', 'Initech', 5, 5),
    ];
    expect(sortCustomers(given).map((c) => c.name)).toEqual([
      'Initech',
      'Globex',
      'Acme',
      'banana Co',
      'umbrella',
    ]);
    // The list given is left as it was.
    expect(given.map((c) => c.id)).toEqual(['1', '2', '3', '4', '5']);
  });

  test('a customer’s counts, in English and Spanish, one and many', () => {
    expect(requestCounts(customer('1', 'Acme', 2, 5))).toBe('2 open of 5 requests');
    expect(requestCounts(customer('1', 'Acme', 1, 1))).toBe('1 open of 1 request');
    expect(requestCounts(customer('1', 'Acme', 0, 3))).toBe('0 open of 3 requests');
    expect(requestCounts(customer('1', 'Acme', 1, 1), 'es')).toBe('1 abierta de 1 petición');
    expect(requestCounts(customer('1', 'Acme', 2, 5), 'es')).toBe('2 abiertas de 5 peticiones');
  });

  test('what the list leaves out is said, and nothing when it shows them all', () => {
    expect(moreRequests(100, 100)).toBeNull();
    expect(moreRequests(101, 100)).toBe('and 1 more request');
    expect(moreRequests(103, 100, 'es')).toBe('y 3 peticiones más');
  });
});

describe('the board’s customer filter', () => {
  const base = { status: 'TODO' as const, priority: 'NONE' as const, assigneeId: null };

  test('keeps only issues the customer asked for; a card made offline has none', () => {
    const filter = { customerId: ACME };
    expect(matchesFilter({ ...base, customerIds: [GLOBEX, ACME] }, filter)).toBe(true);
    expect(matchesFilter({ ...base, customerIds: [GLOBEX] }, filter)).toBe(false);
    expect(matchesFilter({ ...base, customerIds: [] }, filter)).toBe(false);
    expect(matchesFilter(base, filter)).toBe(false);
    expect(matchesFilter(base, {})).toBe(true);
  });

  test('lives in the address as customer=, and a mangled id is dropped', () => {
    const filter = withField({}, 'customerId', ACME);
    expect(filterToQuery(filter)).toBe(`customer=${ACME}`);
    expect(filterFromParams(new URLSearchParams(`customer=${ACME}`))).toEqual({ customerId: ACME });
    expect(filterFromParams(new URLSearchParams('customer=acme'))).toEqual({});
    expect(withField(filter, 'customerId', '')).toEqual({});
  });

  test('names a customer by id only: no word for none', () => {
    expect(boardFilterSchema.safeParse({ customerId: 'none' }).success).toBe(false);
    expect(boardFilterSchema.safeParse({ customerId: ACME }).success).toBe(true);
  });
});

describe('ordering a board by most requested', () => {
  const card = (
    id: string,
    customerIds: string[] | undefined,
    priority: 'NONE' | 'LOW' | 'HIGH' = 'NONE',
  ) => ({ id, priority, number: 1, ...(customerIds ? { customerIds } : {}) });

  test('the most asked for first, then the most urgent, then hand order', () => {
    const cards = [
      card('none', []),
      card('offline', undefined),
      card('one-low', [ACME], 'LOW'),
      card('two', [ACME, GLOBEX]),
      card('one-high', [GLOBEX], 'HIGH'),
    ];
    expect(sortCards(cards, 'requested').map((c) => c.id)).toEqual([
      'two',
      'one-high',
      'one-low',
      'none',
      'offline',
    ]);
    expect(sortFromParams(new URLSearchParams('sort=requested'))).toBe('requested');
  });
});
