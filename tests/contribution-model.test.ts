import { describe, expect, test } from 'bun:test';
import { statusAt } from '@robis/api/status-stretches';
import { AUTHOR_UPDATE_COUNT_MAX, authorCounts, GATEWAY_GRANTS } from '@robis/database';
import { batchesByAuthor } from '@robis/realtime/documents';
import {
  CONTRIBUTION_CATEGORIES,
  CONTRIBUTION_FROM_TABLES,
  CONTRIBUTION_FROM_TRAIL,
  CONTRIBUTION_ITEMS_MAX,
  CONTRIBUTION_MIN_COUNT,
  CONTRIBUTION_VERIFY_RANGE_MAX,
  can,
  canonicalJson,
  mayReadContribution,
  periodBounds,
  periodDays,
  recordDigest,
  tenRule,
  verifyRangeProblem,
} from '@robis/shared';
import * as Y from 'yjs';

/**
 * Contribution records (Milestone C), the parts that need no database: the
 * ten rule, who may read whose record, the period's edges, the status an
 * issue was in when someone commented, the per author counts compaction
 * keeps, and the gateway storing one batch per author.
 */

describe('the ten rule', () => {
  test('below ten the list alone, with no figure', () => {
    const items = Array.from({ length: CONTRIBUTION_MIN_COUNT - 1 }, (_, i) => i);
    expect(tenRule(items)).toEqual({ count: null, items, more: false });
    expect(tenRule([])).toEqual({ count: null, items: [], more: false });
  });

  test('from ten the figure, with the newest events behind it', () => {
    const ten = Array.from({ length: CONTRIBUTION_MIN_COUNT }, (_, i) => i);
    expect(tenRule(ten)).toEqual({ count: 10, items: ten, more: false });
    const many = Array.from({ length: CONTRIBUTION_ITEMS_MAX + 5 }, (_, i) => i);
    const ruled = tenRule(many);
    expect(ruled.count).toBe(CONTRIBUTION_ITEMS_MAX + 5);
    expect(ruled.items).toHaveLength(CONTRIBUTION_ITEMS_MAX);
    expect(ruled.items[0]).toBe(0);
    expect(ruled.more).toBe(true);
  });
});

describe('who may read whose record', () => {
  const me = 'a0000000-0000-4000-8000-000000000001';
  const them = 'a0000000-0000-4000-8000-000000000002';

  test('members and above read their own and the team’s', () => {
    for (const role of ['MEMBER', 'ADMIN', 'OWNER'] as const) {
      expect(mayReadContribution({ role, userId: me }, me)).toBe(true);
      expect(mayReadContribution({ role, userId: me }, them)).toBe(true);
    }
  });

  test('a guest reads neither, not even their own', () => {
    expect(can('GUEST', 'contribution:read_own')).toBe(false);
    expect(can('GUEST', 'contribution:read_team')).toBe(false);
    expect(mayReadContribution({ role: 'GUEST', userId: me }, me)).toBe(false);
    expect(mayReadContribution({ role: 'GUEST', userId: me }, them)).toBe(false);
  });
});

describe('the period', () => {
  test('runs from the first day’s start to the end of the last', () => {
    const { start, end } = periodBounds('2026-12-01', '2026-12-31');
    expect(start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(periodDays('2026-12-01', '2026-12-31')).toBe(31);
    expect(periodDays('2026-12-26', '2026-12-26')).toBe(1);
  });

  test('runs midnight to midnight on the clock of the zone asked for', () => {
    const { start, end } = periodBounds('2026-12-01', '2026-12-31', 'America/New_York');
    expect(start.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(end.toISOString()).toBe('2027-01-01T05:00:00.000Z');
    // East of UTC the day starts the evening before, in UTC.
    expect(periodBounds('2026-12-10', '2026-12-10', 'Asia/Tokyo').start.toISOString()).toBe(
      '2026-12-09T15:00:00.000Z',
    );
  });

  test('a day the clocks change on is the day as it was lived, 23 or 25 hours', () => {
    const spring = periodBounds('2026-03-08', '2026-03-08', 'America/New_York');
    expect(spring.start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(spring.end.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(periodDays('2026-03-01', '2026-03-31')).toBe(31);
  });
});

describe('the status an issue was in at a moment', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 9, minute));
  const moves = [
    { at: at(10), from: 'TODO', to: 'IN_PROGRESS' },
    { at: at(20), from: 'IN_PROGRESS', to: 'IN_REVIEW' },
    { at: at(30), from: 'IN_REVIEW', to: 'DONE' },
  ];

  test('the last move before it says where it went', () => {
    expect(statusAt(moves, at(25), 'DONE')).toBe('IN_REVIEW');
    expect(statusAt(moves, at(35), 'DONE')).toBe('DONE');
  });

  test('before any move, where the first move came from', () => {
    expect(statusAt(moves, at(5), 'DONE')).toBe('TODO');
  });

  test('with no moves at all, where it is now', () => {
    expect(statusAt([], at(5), 'IN_REVIEW')).toBe('IN_REVIEW');
  });
});

describe('per author counts', () => {
  /** A replica typing as someone, returning the update it made. */
  function typed(doc: Y.Doc, edit: (text: Y.Text) => void): Uint8Array {
    const before = Y.encodeStateVector(doc);
    edit(doc.getText('content'));
    return Y.encodeStateAsUpdate(doc, before);
  }

  test('two people editing one document are each counted what they wrote and removed', () => {
    const alice = 'a0000000-0000-4000-8000-00000000000a';
    const bob = 'a0000000-0000-4000-8000-00000000000b';
    const day = new Date('2026-12-20T10:00:00Z');
    const later = new Date('2026-12-21T10:00:00Z');
    const replica = new Y.Doc();
    const updates = [
      {
        update: typed(replica, (t) => t.insert(0, 'Hello world')),
        authorId: alice,
        createdAt: day,
      },
      { update: typed(replica, (t) => t.insert(11, ', from Bob')), authorId: bob, createdAt: day },
      { update: typed(replica, (t) => t.delete(0, 5)), authorId: bob, createdAt: later },
      { update: typed(replica, (t) => t.insert(0, 'Hi')), authorId: alice, createdAt: later },
      // An agent from the server: it moves the text but is counted for nobody.
      { update: typed(replica, (t) => t.insert(0, '>> ')), authorId: null, createdAt: later },
    ];
    const doc = new Y.Doc();
    const counts = authorCounts(doc, updates);

    expect(doc.getText('content').toString()).toBe('>> Hi world, from Bob');
    expect(counts).toEqual(
      expect.arrayContaining([
        { userId: alice, day: '2026-12-20', inserted: 11, removed: 0 },
        { userId: bob, day: '2026-12-20', inserted: 10, removed: 0 },
        { userId: bob, day: '2026-12-21', inserted: 0, removed: 5 },
        { userId: alice, day: '2026-12-21', inserted: 2, removed: 0 },
      ]),
    );
    expect(counts).toHaveLength(4);
  });

  test('an update already in the snapshot counts nothing a second time', () => {
    const replica = new Y.Doc();
    const update = typed(replica, (t) => t.insert(0, 'Once'));
    const doc = new Y.Doc();
    Y.applyUpdate(doc, update);
    const author = 'a0000000-0000-4000-8000-00000000000a';
    expect(authorCounts(doc, [{ update, authorId: author, createdAt: new Date() }])).toEqual([]);
  });

  test('one huge update counts for no more than the most one update may', () => {
    const replica = new Y.Doc();
    const author = 'a0000000-0000-4000-8000-00000000000a';
    const createdAt = new Date('2026-12-20T10:00:00Z');
    const huge = typed(replica, (t) => t.insert(0, 'x'.repeat(AUTHOR_UPDATE_COUNT_MAX * 3)));
    const wiped = typed(replica, (t) => t.delete(0, AUTHOR_UPDATE_COUNT_MAX * 3));
    const doc = new Y.Doc();
    const counts = authorCounts(doc, [
      { update: huge, authorId: author, createdAt },
      { update: wiped, authorId: author, createdAt },
    ]);
    // The document still moves in full; only the count is capped.
    expect(doc.getText('content').length).toBe(0);
    expect(counts).toEqual([
      {
        userId: author,
        day: '2026-12-20',
        inserted: AUTHOR_UPDATE_COUNT_MAX,
        removed: AUTHOR_UPDATE_COUNT_MAX,
      },
    ]);
  });

  test('the gateway may change the counts, never whose, which document or which day', () => {
    expect(GATEWAY_GRANTS.document_author_counts).toEqual([
      'select',
      'insert',
      'update (inserted, removed)',
    ]);
  });
});

describe('a range to check', () => {
  test('runs forwards, from one, within safe numbers', () => {
    expect(verifyRangeProblem({ fromSeq: 1, toSeq: 1 })).toBeNull();
    expect(verifyRangeProblem({ fromSeq: 5, toSeq: 2 })).toBe('bad_range');
    expect(verifyRangeProblem({ fromSeq: 0, toSeq: 2 })).toBe('bad_range');
    expect(verifyRangeProblem({ fromSeq: 1, toSeq: Number.MAX_SAFE_INTEGER + 2 })).toBe(
      'bad_range',
    );
    expect(verifyRangeProblem({ fromSeq: 1.5, toSeq: 3 })).toBe('bad_range');
  });

  test('covers at most the most one check walks', () => {
    expect(
      verifyRangeProblem({ fromSeq: 10, toSeq: 10 + CONTRIBUTION_VERIFY_RANGE_MAX }),
    ).toBeNull();
    expect(verifyRangeProblem({ fromSeq: 10, toSeq: 11 + CONTRIBUTION_VERIFY_RANGE_MAX })).toBe(
      'range_too_large',
    );
  });
});

describe('what a file’s check covers', () => {
  test('every category is either from the trail or from tables, never both', () => {
    expect([...CONTRIBUTION_FROM_TRAIL, ...CONTRIBUTION_FROM_TABLES].sort()).toEqual(
      [...CONTRIBUTION_CATEGORIES].sort(),
    );
    for (const table of ['documents', 'time', 'meetings', 'answers', 'unblocked'] as const) {
      expect(CONTRIBUTION_FROM_TABLES).toContain(table);
    }
  });
});

describe('a record’s digest', () => {
  test('is the same for the same record, whatever the order of its keys', async () => {
    const one = { b: 1, a: [{ y: 'x', x: null }], when: new Date('2026-12-20T10:00:00Z') };
    const two = { when: '2026-12-20T10:00:00.000Z', a: [{ x: null, y: 'x' }], b: 1 };
    expect(canonicalJson(one)).toBe(canonicalJson(two));
    expect(canonicalJson(one)).toBe(
      '{"a":[{"x":null,"y":"x"}],"b":1,"when":"2026-12-20T10:00:00.000Z"}',
    );
    expect(await recordDigest(one)).toBe(await recordDigest(two));
  });

  test('is SHA-256 of the canonical JSON, and changes with any value', async () => {
    const digest = await recordDigest({ a: 1 });
    expect(digest).toBe(new Bun.CryptoHasher('sha256').update('{"a":1}').digest('hex'));
    expect(await recordDigest({ a: 2 })).not.toBe(digest);
  });
});

describe('the gateway stores one batch per author', () => {
  test('edits are grouped by who typed them, in the order each first appeared', () => {
    const edit = (n: number, authorId: string | null) => ({
      update: new Uint8Array([n]),
      authorId,
    });
    const batches = batchesByAuthor([edit(1, 'a'), edit(2, 'b'), edit(3, 'a'), edit(4, null)]);
    expect(batches.map((batch) => [batch.authorId, batch.edits.map((e) => e.update[0])])).toEqual([
      ['a', [1, 3]],
      ['b', [2]],
      [null, [4]],
    ]);
  });
});
