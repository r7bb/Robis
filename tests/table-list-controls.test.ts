import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The phone list and the pieces it shares with the wide table (Group by). */
const source = ['board-table-phone.tsx', 'board-table-parts.tsx']
  .map((file) => readFileSync(join(import.meta.dir, '../frontend/features/board', file), 'utf8'))
  .join('\n')
  .replace(/\s+/g, ' ');

/** The list form of the table, beside the chat or on a phone. */
const list = source.slice(
  source.indexOf('function PhoneList('),
  source.indexOf('/** One issue in'),
);

describe('the narrow table’s sort and group choices', () => {
  test('sit side by side when there is room, one under the other on a phone', () => {
    expect(list).toContain('<div className="flex flex-col gap-2 sm:flex-row">');
    expect(list).toContain('<div className="min-w-0 sm:flex-1"> <PhoneSort');
    expect(list).toContain('<div className="min-w-0 sm:flex-1"> <GroupPick');
  });

  test('give both labels one width, so the two boxes start at the same place', () => {
    expect(source).toContain(`<span className="w-16 shrink-0">{t('table.sortBy')}</span>`);
    expect(source).toMatch(
      /<span className=\{tall \? 'w-16 shrink-0' : undefined\}>\{t\('table\.groupBy'\)\}<\/span>/,
    );
  });
});
