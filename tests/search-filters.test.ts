import { describe, expect, test } from 'bun:test';
import {
  dropSearchFilter,
  parseSearchQuery,
  SEARCH_FILTERS_MAX,
  searchCreatedRange,
  withoutSearchFilters,
} from '@robis/shared';

/**
 * Search filters typed in the box (Slack and Linear have them): `from:@ana`,
 * `in:#ops`, `on:WEB`, `is:open`, `assignee:me`, `before:`, `after:` and
 * `during:`. Read by one small function shared by the page and the API; the
 * words left over are searched as before. Anything it does not know stays a
 * word, never an error.
 */

const kinds = (query: string) =>
  parseSearchQuery(query).filters.map((filter) => `${filter.kind}:${filter.value}`);

describe('each filter', () => {
  test('from: a person by username, with or without the @, or me', () => {
    expect(kinds('from:@ana.l')).toEqual(['from:ana.l']);
    expect(kinds('from:Ana_L')).toEqual(['from:ana_l']);
    expect(kinds('from:me')).toEqual(['from:me']);
    expect(kinds('from:@ME')).toEqual(['from:me']);
  });

  test('assignee: a person, or me', () => {
    expect(kinds('assignee:@sam assignee:me')).toEqual(['assignee:sam', 'assignee:me']);
  });

  test('in: a room, with or without the #, as its name is kept', () => {
    expect(kinds('in:#Ops-Team')).toEqual(['in:ops-team']);
    expect(kinds('in:general')).toEqual(['in:general']);
  });

  test('on: a board key, in capitals', () => {
    expect(kinds('on:web')).toEqual(['on:WEB']);
    expect(kinds('on:API2')).toEqual(['on:API2']);
  });

  test('is: open or done', () => {
    expect(kinds('is:open is:DONE')).toEqual(['is:open', 'is:done']);
  });

  test('before and after: a real calendar day', () => {
    expect(kinds('before:2026-12-01 after:2026-02-28')).toEqual([
      'before:2026-12-01',
      'after:2026-02-28',
    ]);
  });

  test('during: today, this week or this month', () => {
    expect(kinds('during:today during:Week during:month')).toEqual([
      'during:today',
      'during:week',
      'during:month',
    ]);
  });

  test('the filter name is read in any case', () => {
    expect(kinds('FROM:@ana IS:open')).toEqual(['from:ana', 'is:open']);
  });
});

describe('the words left', () => {
  test('are searched as before, the filters taken out', () => {
    const read = parseSearchQuery('deploy from:@ana pipeline is:open');
    expect(read.text.split(/\s+/).filter(Boolean)).toEqual(['deploy', 'pipeline']);
    expect(read.filters.map((filter) => filter.kind)).toEqual(['from', 'is']);
  });

  test('keep their own spacing, so a word still being typed stays the last one', () => {
    expect(parseSearchQuery('from:@ana pipe').text).toBe(' pipe');
    expect(parseSearchQuery('pipe from:@ana').text).toBe('pipe ');
  });

  test('a query of filters alone leaves no words', () => {
    expect(parseSearchQuery('from:me is:open').text.trim()).toBe('');
  });

  test('each filter says where it was typed', () => {
    const query = 'fix in:#ops now';
    const [filter] = parseSearchQuery(query).filters;
    expect(query.slice(filter!.start, filter!.end)).toBe('in:#ops');
    expect(filter!.raw).toBe('in:#ops');
  });
});

describe('anything else stays a word', () => {
  test('an unknown filter name', () => {
    const read = parseSearchQuery('label:bug has:link');
    expect(read.filters).toEqual([]);
    expect(read.text).toBe('label:bug has:link');
  });

  test('a value that cannot be what the filter takes', () => {
    for (const query of [
      'is:closed',
      'during:year',
      'before:2026-02-30',
      'after:26-1-1',
      'before:2026-13-01',
      'after:9999-12-31',
      'before:0001-01-01',
      'after:1969-12-31',
      'before:2101-01-01',
      'on:1WEB',
      'on:TOOLONGKEY',
      'from:@a',
      'from:@-ana',
      'from:',
      'in:#',
      'in:#Ops!',
      'from:@ana,',
    ]) {
      const read = parseSearchQuery(query);
      expect(
        read.filters.filter((filter) => filter.raw === query.split(' ')[0]),
        query,
      ).toEqual([]);
    }
  });

  test('a filter inside a quoted phrase', () => {
    const read = parseSearchQuery('"from:@ana said" in:#ops');
    expect(read.filters.map((filter) => filter.kind)).toEqual(['in']);
    expect(read.text).toContain('"from:@ana said"');
  });

  test('a filter after an open quote', () => {
    expect(parseSearchQuery('"still typing from:@ana').filters).toEqual([]);
  });

  test('an exclusion or an escape is a word', () => {
    expect(parseSearchQuery('-from:@ana \\in:#ops').filters).toEqual([]);
  });
});

describe('bounds', () => {
  test('at most SEARCH_FILTERS_MAX filters are read; the rest stay words', () => {
    const query = Array.from({ length: SEARCH_FILTERS_MAX + 3 }, () => 'is:open').join(' ');
    const read = parseSearchQuery(query);
    expect(read.filters).toHaveLength(SEARCH_FILTERS_MAX);
    expect(read.text.trim().split(/\s+/)).toHaveLength(3);
  });

  test('hostile input of 100,000 characters is read in linear time', () => {
    const hostile = [
      'from:@'.repeat(20_000),
      `${'a'.repeat(99_990)}:${'b'.repeat(9)}`,
      `${'"'.repeat(50_000)}${' from:@ana'.repeat(5_000)}`.slice(0, 100_000),
      'is:open '.repeat(12_500),
      `in:#${'-'.repeat(99_996)}`,
    ];
    for (const query of hostile) {
      const started = performance.now();
      parseSearchQuery(query);
      expect(performance.now() - started).toBeLessThan(250);
    }
  });

  test('empty and blank queries read as nothing', () => {
    expect(parseSearchQuery('')).toEqual({ text: '', filters: [] });
    expect(parseSearchQuery('   ').filters).toEqual([]);
  });
});

describe('taking filters out again', () => {
  test('withoutSearchFilters keeps every word but the ones named', () => {
    const query = 'deploy from:@ana in:#ops';
    const read = parseSearchQuery(query);
    const kept = withoutSearchFilters(query, read.filters.slice(0, 1));
    expect(kept).toBe('deploy  in:#ops');
  });

  test('dropSearchFilter removes one, and one space with it', () => {
    const query = 'deploy from:@ana in:#ops';
    const [from, inRoom] = parseSearchQuery(query).filters;
    expect(dropSearchFilter(query, from!)).toBe('deploy in:#ops');
    expect(dropSearchFilter(query, inRoom!)).toBe('deploy from:@ana');
    expect(dropSearchFilter('is:open', parseSearchQuery('is:open').filters[0]!)).toBe('');
  });
});

describe('the days a date filter means', () => {
  const NOW = new Date('2026-12-27T10:00:00Z');
  const range = (query: string, zone = 'UTC') =>
    searchCreatedRange(parseSearchQuery(query).filters, NOW, zone);

  test('before a day is before it starts; after a day is from the next', () => {
    expect(range('before:2026-12-01')).toEqual({
      from: null,
      until: new Date('2026-12-01T00:00:00Z'),
    });
    expect(range('after:2026-12-01')).toEqual({
      from: new Date('2026-12-02T00:00:00Z'),
      until: null,
    });
  });

  test('in the person’s own zone', () => {
    expect(range('before:2026-12-01', 'Asia/Kolkata').until).toEqual(
      new Date('2026-11-30T18:30:00Z'),
    );
    expect(range('during:today', 'America/New_York')).toEqual({
      from: new Date('2026-12-27T05:00:00Z'),
      until: new Date('2026-12-28T05:00:00Z'),
    });
  });

  test('during today, this week from Monday, this month from the first', () => {
    expect(range('during:today')).toEqual({
      from: new Date('2026-12-27T00:00:00Z'),
      until: new Date('2026-12-28T00:00:00Z'),
    });
    // 27 December 2026 is a Sunday: the week began on Monday the 21st.
    expect(range('during:week')).toEqual({
      from: new Date('2026-12-21T00:00:00Z'),
      until: new Date('2026-12-28T00:00:00Z'),
    });
    expect(range('during:month')).toEqual({
      from: new Date('2026-12-01T00:00:00Z'),
      until: new Date('2027-01-01T00:00:00Z'),
    });
  });

  test('several narrow to where they all hold', () => {
    expect(range('during:month after:2026-12-10 before:2026-12-20 before:2026-12-25')).toEqual({
      from: new Date('2026-12-11T00:00:00Z'),
      until: new Date('2026-12-20T00:00:00Z'),
    });
  });

  test('no date filter is no range', () => {
    expect(range('from:me')).toEqual({ from: null, until: null });
  });
});
