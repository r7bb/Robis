import { describe, expect, test } from 'bun:test';
import {
  consideredLine,
  customersLine,
  gatheredLine,
  similarityLine,
  themeCounts,
  themeKey,
  trendLine,
} from '@robis/web/features/signals/signal-model.ts';

/** Signals' words: counts, customers, trend, how it was grouped and what gathering did. */

describe('signal model', () => {
  test('a theme is keyed by the issue that names it', () => {
    expect(themeKey({ label: 'Dark mode', issues: [{ id: 'i1' }, { id: 'i2' }] })).toBe('i1');
    expect(themeKey({ label: 'Dark mode', issues: [] })).toBe('Dark mode');
  });

  test('counts requests and customers in both languages, one and many', () => {
    expect(themeCounts({ requests: 1, customers: 1 })).toBe('1 request from 1 customer');
    expect(themeCounts({ requests: 5, customers: 3 })).toBe('5 requests from 3 customers');
    expect(themeCounts({ requests: 5, customers: 3 }, 'es')).toBe('5 peticiones de 3 clientes');
  });

  test('names the customers shown and says how many are not', () => {
    expect(customersLine({ customers: 2, customerNames: ['Acme', 'Globex'] })).toBe('Acme, Globex');
    expect(customersLine({ customers: 7, customerNames: ['Acme', 'Globex'] })).toBe(
      'Acme, Globex and 5 more',
    );
  });

  test('says the last 14 days against the 14 before', () => {
    expect(trendLine({ recent: 4, previous: 1, rising: true })).toBe(
      '4 in the last 14 days, 1 in the 14 before.',
    );
  });

  test('says how titles were compared, as a whole percentage', () => {
    expect(similarityLine({ by: 'embeddings', threshold: 0.55 })).toBe(
      'Grouped by what the titles mean: titles at least 55% alike go together.',
    );
    expect(similarityLine({ by: 'words', threshold: 0.45 })).toContain('words titles share');
    expect(similarityLine({ by: 'service-words', threshold: 0.4 })).toContain('40%');
  });

  test('says the list was capped only when it was', () => {
    expect(consideredLine({ considered: 12, total: 12 })).toBeNull();
    expect(consideredLine({ considered: 3000, total: 4120 })).toBe(
      'Grouped from the newest 3,000 of 4,120 requests.',
    );
  });

  test('says what gathering did, and when some were left off', () => {
    const done = {
      issue: { key: 'WEB-9' },
      customersAdded: 3,
      customersSkipped: 0,
      related: 1,
      relatedSkipped: 0,
    };
    expect(gatheredLine(done)).toBe('WEB-9 now has 3 more customers and 1 more linked issue.');
    expect(gatheredLine({ ...done, customersSkipped: 2 })).toContain(
      'Some were left off, as an issue lists at most 50 customers and links to at most 20 issues.',
    );
  });
});
