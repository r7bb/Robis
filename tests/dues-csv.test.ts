import { describe, expect, test } from 'bun:test';
import { duesCsv, duesCsvName } from '@robis/web/features/dues/dues-csv.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * A dues roster as CSV, for a Treasurer’s spreadsheet: one row a member,
 * the amount as a plain number, the status and headers in the reader’s
 * language, and nothing a spreadsheet would run as a formula.
 */

const period = { name: 'Spring term', amountMinor: 1500, currency: 'GBP' };

const lines = [
  {
    member: { id: 'a', name: 'Ines Duarte', username: 'ines' },
    mark: {
      status: 'paid' as const,
      note: 'Cash at the stall',
      markedOn: '2026-10-03',
      markedByName: 'Tomas Reyes',
    },
  },
  {
    member: { id: 'b', name: '=HYPERLINK("x")', username: 'odd' },
    mark: { status: 'waived' as const, note: null, markedOn: '2026-10-04', markedByName: null },
  },
  { member: { id: 'c', name: 'Mara, Jr', username: 'mara' }, mark: null },
];

describe('duesCsv', () => {
  test('one row a member under an English header, amount as a number', () => {
    const rows = duesCsv(period, lines, 'en').trimEnd().split('\r\n');
    expect(rows[0]).toBe('Name,Username,Status,Amount,Currency,Marked on,Marked by,Note');
    expect(rows[1]).toBe(
      'Ines Duarte,ines,Paid,15.00,GBP,2026-10-03,Tomas Reyes,Cash at the stall',
    );
    expect(rows).toHaveLength(4);
  });

  test('a mark by someone since gone reads Former member; no mark leaves the mark cells empty', () => {
    const rows = duesCsv(period, lines, 'en').trimEnd().split('\r\n');
    expect(rows[2]).toContain(',Waived,15.00,GBP,2026-10-04,Former member,');
    expect(rows[3]).toBe('"Mara, Jr",mara,Not marked yet,15.00,GBP,,,');
  });

  test('a name a spreadsheet would run as a formula is kept as text', () => {
    const rows = duesCsv(period, lines, 'en').split('\r\n');
    expect(rows[2]?.startsWith(`"'=HYPERLINK(""x"")"`)).toBe(true);
  });

  test('headers and statuses follow the reader’s language', () => {
    const rows = duesCsv(period, lines, 'es').split('\r\n');
    expect(rows[0]).toBe('Nombre,Usuario,Estado,Importe,Moneda,Marcado el,Marcado por,Nota');
    expect(rows[1]).toContain(',Pagado,');
  });

  test('ends with a line break and keeps the given order', () => {
    const csv = duesCsv(period, lines, 'en');
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.indexOf('Ines')).toBeLessThan(csv.indexOf('Mara'));
  });

  test('an empty roster is the header alone', () => {
    expect(duesCsv(period, [], 'en')).toBe(
      'Name,Username,Status,Amount,Currency,Marked on,Marked by,Note\r\n',
    );
  });
});

describe('duesCsvName', () => {
  test('names the file after the period and the day', () => {
    expect(duesCsvName('Spring term 2027', '2026-12-30')).toBe(
      'dues-spring-term-2027-2026-12-30.csv',
    );
  });

  test('a name with nothing to slug still gives a file name', () => {
    expect(duesCsvName('€€€', '2026-12-30')).toBe('dues-period-2026-12-30.csv');
  });
});

describe('the download button', () => {
  test('its name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      expect(words['dues.csv.downloadFor'].startsWith(words['dues.csv.download'])).toBe(true);
    }
  });
});
