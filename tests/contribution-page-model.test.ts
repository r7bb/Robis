import { describe, expect, test } from 'bun:test';
import { CONTRIBUTION_CATEGORIES } from '@robis/shared';
import {
  CATEGORY_COUNT,
  exportFileName,
  GROUPS,
  itemDay,
  kindLabel,
  periodDates,
  rangeFromFile,
  refHref,
} from '@robis/web/features/contribution/contribution-model.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * The contribution page (C3), its pure parts: the periods, every category
 * shown once, the honest words for meetings, where each event opens, and
 * reading a downloaded record back for its check.
 */

describe('periods', () => {
  test('end today and count today in', () => {
    expect(periodDates('7d', '2026-12-26')).toEqual({ from: '2026-12-20', to: '2026-12-26' });
    expect(periodDates('30d', '2026-03-01')).toEqual({ from: '2026-01-31', to: '2026-03-01' });
    expect(periodDates('365d', '2026-12-31')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
});

describe('categories', () => {
  test('every category is shown, once', () => {
    const shown = GROUPS.flatMap((group) => group.categories);
    expect([...shown].sort()).toEqual([...CONTRIBUTION_CATEGORIES].sort());
  });

  test('meetings say who said yes, never who attended', () => {
    expect(translatePlural('en', CATEGORY_COUNT.meetings, 12)).toBe('Said yes to 12 meetings');
    expect(translatePlural('es', CATEGORY_COUNT.meetings, 12)).toBe('Dijo que sí a 12 reuniones');
  });

  test('kinds are named, and an unknown one is left unnamed', () => {
    expect(kindLabel('comment')).toBe('contribution.kind.comment');
    expect(kindLabel('decision.decided')).toBe('contribution.kind.decided');
    expect(kindLabel('decision.renamed')).toBeNull();
    expect(kindLabel(null)).toBeNull();
  });
});

describe('where an event opens', () => {
  const ws = 'w0000000-0000-4000-8000-000000000001';
  const id = 'a0000000-0000-4000-8000-000000000001';

  test('issues, documents, meetings, threads and asks have a page; a decision not yet', () => {
    expect(refHref(ws, { type: 'issue', id, key: 'WEB-1', title: 'A' })).toContain(id);
    expect(refHref(ws, { type: 'document', id, title: 'D' })).toContain(id);
    expect(refHref(ws, { type: 'meeting', id, title: 'M' })).toBe(
      `/workspaces/${ws}/meetings#meeting-${id}`,
    );
    expect(refHref(ws, { type: 'thread', id, spaceId: id, title: 'T' })).toContain(id);
    expect(refHref(ws, { type: 'ask', channelId: id, messageId: id })).toContain(`#message-${id}`);
    expect(refHref(ws, { type: 'decision', id, title: null })).toBeNull();
  });

  test('a day known only in UTC is shown as that day anywhere', () => {
    expect(itemDay('2026-12-20T00:00:00.000Z', 'time')).toBe('20 Dec');
  });
});

describe('a downloaded record', () => {
  const file = (range: unknown) =>
    JSON.stringify({ format: 'robis-contribution', version: 1, audit: { range, head: null } });

  test('gives back the range it names', () => {
    const range = { fromSeq: 3, toSeq: 40, toHash: 'f'.repeat(64) };
    expect(rangeFromFile(file(range))).toEqual(range);
  });

  test('says when its period had nothing in the trail', () => {
    expect(rangeFromFile(file(null))).toBe('empty');
  });

  test('anything else is not a record', () => {
    expect(rangeFromFile('not json')).toBeNull();
    expect(rangeFromFile(JSON.stringify({ format: 'something-else' }))).toBeNull();
    expect(rangeFromFile(file({ fromSeq: 0, toSeq: 4, toHash: 'x' }))).toBeNull();
  });

  test('is named for whose and which days', () => {
    expect(exportFileName('Ada Lovelace', '2026-12-01', '2026-12-26')).toBe(
      'robis-contribution-ada-lovelace-2026-12-01-to-2026-12-26.json',
    );
    expect(exportFileName('***', '2026-12-01', '2026-12-26')).toBe(
      'robis-contribution-record-2026-12-01-to-2026-12-26.json',
    );
  });
});
