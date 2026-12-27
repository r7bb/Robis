import { describe, expect, test } from 'bun:test';
import { CONTRIBUTION_CATEGORIES, CONTRIBUTION_FROM_TRAIL, recordDigest } from '@robis/shared';
import {
  CATEGORY_COUNT,
  CATEGORY_MORE,
  categoryAnchor,
  digestHolds,
  exportFileName,
  GROUPS,
  itemDay,
  kindLabel,
  periodDates,
  readRecordFile,
  refHref,
  sourceBadge,
  sourceLabel,
  stripFigure,
  todayIn,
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

describe('today', () => {
  test('is the day on the reader’s clock, not UTC’s', () => {
    const lateInBoston = new Date('2026-12-10T03:00:00.000Z');
    expect(todayIn('America/New_York', lateInBoston)).toBe('2026-12-09');
    expect(todayIn('UTC', lateInBoston)).toBe('2026-12-10');
    expect(todayIn('Asia/Tokyo', new Date('2026-12-09T16:00:00.000Z'))).toBe('2026-12-10');
  });
});

describe('the strip of counts', () => {
  const entry = (count: number | null, items: number, minutes = 0) => ({
    category: 'filed' as const,
    count,
    items: Array.from({ length: items }, () => ({
      at: '2026-12-01T00:00:00.000Z',
      kind: null,
      ref: { type: 'decision' as const, id: 'x', title: null },
      written: null,
      minutes: null,
    })),
    more: false,
    partial: false,
    total: minutes ? { inserted: 0, removed: 0, minutes } : null,
  });

  test('from ten up, the figure', () => {
    expect(stripFigure(entry(12, 12))).toEqual({ kind: 'count', count: 12 });
  });

  test('below ten, the events, as the card lists them, never a bare figure', () => {
    expect(stripFigure(entry(null, 3))).toEqual({ kind: 'events', count: 3 });
    expect(stripFigure(entry(null, 0))).toEqual({ kind: 'none' });
  });

  test('time from ten up is the time logged, not the number of entries', () => {
    expect(stripFigure({ ...entry(14, 14, 615), category: 'time' })).toEqual({
      kind: 'time',
      minutes: 615,
    });
  });

  test('links to each card by its own anchor', () => {
    const anchors = CONTRIBUTION_CATEGORIES.map(categoryAnchor);
    expect(new Set(anchors).size).toBe(CONTRIBUTION_CATEGORIES.length);
    expect(categoryAnchor('meetingNotes')).toBe('contribution-meetingNotes');
  });
});

describe('categories', () => {
  test('every category is shown, once', () => {
    const shown = GROUPS.flatMap((group) => group.categories);
    expect([...shown].sort()).toEqual([...CONTRIBUTION_CATEGORIES].sort());
  });

  test('the longer definition, where there is one, sits behind the info button', () => {
    expect(CATEGORY_MORE.documents).toBe('contribution.more.documents');
    expect(CATEGORY_MORE.meetings).toBe('contribution.more.meetings');
    expect(CATEGORY_MORE.filed).toBeNull();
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
  const record = {
    user: { id: 'a0000000-0000-4000-8000-00000000000a', name: 'Ada' },
    from: '2026-12-01',
    to: '2026-12-26',
    categories: [{ category: 'filed', count: null, items: [], more: false }],
  };
  const file = async (range: unknown, body: unknown = record) =>
    JSON.stringify({
      format: 'robis-contribution',
      version: 1,
      record: body,
      digest: { algorithm: 'sha256', value: await recordDigest(record) },
      audit: { range, head: null },
    });

  test('gives back the range it names, and its record matches its digest', async () => {
    const range = { fromSeq: 3, toSeq: 40, toHash: 'f'.repeat(64) };
    const read = readRecordFile(await file(range));
    expect(read?.range).toEqual(range);
    expect(await digestHolds(read!)).toBe(true);
  });

  test('says when its period had nothing in the trail', async () => {
    expect(readRecordFile(await file(null))?.range).toBeNull();
  });

  test('a record changed after it was downloaded no longer matches its digest', async () => {
    const edited = { ...record, user: { ...record.user, name: 'Someone else' } };
    const read = readRecordFile(await file(null, edited));
    expect(read).not.toBeNull();
    expect(await digestHolds(read!)).toBe(false);
  });

  test('keys in another order are the same record', async () => {
    const reordered = {
      categories: record.categories,
      to: record.to,
      from: record.from,
      user: record.user,
    };
    expect(await digestHolds(readRecordFile(await file(null, reordered))!)).toBe(true);
  });

  test('anything else is not a record', async () => {
    expect(readRecordFile('not json')).toBeNull();
    expect(readRecordFile(JSON.stringify({ format: 'something-else' }))).toBeNull();
    expect(readRecordFile(await file({ fromSeq: 0, toSeq: 4, toHash: 'x' }))).toBeNull();
    // Without a digest it cannot be checked as a record.
    const undigested = JSON.parse(await file(null)) as Record<string, unknown>;
    delete undigested.digest;
    expect(readRecordFile(JSON.stringify(undigested))).toBeNull();
  });

  test('every category says where it comes from, the trail or tables that can change', () => {
    for (const category of CONTRIBUTION_CATEGORIES) {
      expect(sourceLabel(category)).toBe(
        CONTRIBUTION_FROM_TRAIL.includes(category)
          ? 'contribution.source.trail'
          : 'contribution.source.tables',
      );
    }
    expect(sourceBadge('finished')).toBe('contribution.badge.trail');
    expect(sourceBadge('documents')).toBe('contribution.badge.tables');
    expect(sourceBadge('time')).toBe('contribution.badge.tables');
    expect(sourceLabel('documents')).toBe('contribution.source.tables');
    expect(sourceLabel('time')).toBe('contribution.source.tables');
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
