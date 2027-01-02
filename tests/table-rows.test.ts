import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { readRows, SNUG_CELLS, TABLE_ROWS_KEY } from '@robis/web/features/board/table-rows.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

describe('the table’s row height, kept in this browser', () => {
  test('reads snug only from the one word kept', () => {
    expect(readRows(JSON.stringify(['snug']))).toEqual(['snug']);
  });

  test('is roomy with nothing kept, or anything odd kept', () => {
    expect(readRows(null)).toEqual([]);
    expect(readRows('[]')).toEqual([]);
    expect(readRows('not json')).toEqual([]);
    expect(readRows('{"snug":true}')).toEqual([]);
    expect(readRows('"snug"')).toEqual([]);
  });

  test('is kept under one key for every board', () => {
    expect(TABLE_ROWS_KEY).toBe('robis:table-rows');
  });
});

describe('snug rows in the wide table', () => {
  const table = readFileSync('frontend/features/board/board-table.tsx', 'utf8');

  test('take room off every cell, beating each cell’s own padding', () => {
    expect(SNUG_CELLS).toBe('[&_td]:py-1');
    expect(table).toMatch(/\$\{snug \? SNUG_CELLS : ''\}/);
  });

  test('are chosen beside Nested, in both languages', () => {
    expect(table.indexOf('<SnugPick')).toBeGreaterThan(table.indexOf('<NestPick'));
    expect(translate('en', 'table.snugRows')).toBe('Snug rows');
    expect(translate('es', 'table.snugRows')).toBe('Filas juntas');
  });
});
