import { describe, expect, test } from 'bun:test';
import { closedStatusList } from '@robis/database';
import { CLOSED_STATUSES, ISSUE_STATUSES, isClosed } from '@robis/shared';
import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

/**
 * "Still open" is one rule: done or cancelled is finished with, anything
 * else is open. The board, notices, counts and Sapha all read it from here.
 */
describe('closed statuses', () => {
  test('done and cancelled are closed; the board’s working columns are not', () => {
    expect(ISSUE_STATUSES.filter(isClosed)).toEqual(['DONE', 'CANCELED']);
    expect(isClosed('TODO')).toBe(false);
    expect(isClosed('IN_REVIEW')).toBe(false);
    expect(isClosed(undefined)).toBe(false);
    expect(isClosed(null)).toBe(false);
  });

  test('every closed status is a real one', () => {
    for (const status of CLOSED_STATUSES) expect(ISSUE_STATUSES).toContain(status);
  });

  test('the SQL list names the same statuses, as literals', () => {
    const rendered = new PgDialect().sqlToQuery(sql`status not in ${closedStatusList}`);
    expect(rendered.sql).toBe("status not in ('DONE', 'CANCELED')");
    expect(rendered.params).toEqual([]);
  });
});
