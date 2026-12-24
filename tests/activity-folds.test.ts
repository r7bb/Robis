import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeFold, foldActivity, moreToShow } from '@robis/web/lib/activity-folds.ts';

const ADA = '00000000-0000-4000-8000-00000000000a';
const BEN = '00000000-0000-4000-8000-00000000000b';
const WR1 = '00000000-0000-4000-8000-000000000001';
const WR2 = '00000000-0000-4000-8000-000000000002';

const event = (
  minute: number,
  eventType: string,
  payload: Record<string, unknown> = { key: 'WR-1' },
  extra: Partial<{ actorId: string | null; actorKind: string; entityId: string }> = {},
) => ({
  id: crypto.randomUUID(),
  actorId: ADA,
  actorKind: 'human',
  entityId: WR1,
  eventType,
  payload,
  createdAt: new Date(Date.UTC(2026, 11, 24, 9, minute)).toISOString(),
  ...extra,
});

describe('a burst in the workspace activity', () => {
  test('edits to one issue by one person close together read as one line', () => {
    const folds = foldActivity([
      event(4, 'issue.updated'),
      event(3, 'issue.updated'),
      event(1, 'issue.updated'),
    ]);
    expect(folds).toHaveLength(1);
    expect(folds[0]?.count).toBe(3);
    expect(describeFold(folds[0]!)).toBe('edited WR-1 3 times');
  });

  test('moves go from the first column to the last', () => {
    const [fold] = foldActivity([
      event(3, 'issue.status_changed', { key: 'WR-1', from: 'IN_PROGRESS', to: 'IN_REVIEW' }),
      event(2, 'issue.status_changed', { key: 'WR-1', from: 'TODO', to: 'IN_PROGRESS' }),
    ]);
    expect(describeFold(fold!)).toBe('moved WR-1 from todo to in review in 2 moves');
  });

  test('moves that end where they began say so', () => {
    const [fold] = foldActivity([
      event(3, 'issue.status_changed', { key: 'WR-1', from: 'DONE', to: 'TODO' }),
      event(2, 'issue.status_changed', { key: 'WR-1', from: 'TODO', to: 'DONE' }),
    ]);
    expect(describeFold(fold!)).toBe('moved WR-1 2 times and left it in todo');
  });

  test('another person, issue or kind of change, or a gap of over ten minutes, starts a new line', () => {
    const folds = foldActivity([
      event(50, 'issue.updated'),
      event(49, 'issue.updated', { key: 'WR-1' }, { actorId: BEN }),
      event(48, 'issue.updated', { key: 'WR-2' }, { entityId: WR2 }),
      event(47, 'issue.updated'),
      event(30, 'issue.updated'),
      event(29, 'issue.status_changed', { key: 'WR-1', from: 'TODO', to: 'DONE' }),
    ]);
    expect(folds.map((fold) => fold.count)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  test('an automation is never folded in with a person, even with no one named', () => {
    const folds = foldActivity([
      event(2, 'issue.updated', { key: 'WR-1' }, { actorId: null, actorKind: 'rule' }),
      event(1, 'issue.updated', { key: 'WR-1' }, { actorId: null, actorKind: 'system' }),
    ]);
    expect(folds).toHaveLength(2);
  });

  test('other events stay one to a line and read as before', () => {
    const folds = foldActivity([event(2, 'comment.created', {}), event(1, 'comment.created', {})]);
    expect(folds.map((fold) => describeFold(fold))).toEqual([
      'commented on an issue',
      'commented on an issue',
    ]);
  });
});

describe('showing more of the activity', () => {
  test('adds a page at a time, then what is left, then nothing', () => {
    expect(moreToShow(100, 20)).toBe(20);
    expect(moreToShow(31, 20)).toBe(11);
    expect(moreToShow(20, 20)).toBe(0);
    expect(moreToShow(12, 20)).toBe(0);
  });

  test('the page offers it and takes the keyboard to the first line it adds', () => {
    const feed = readFileSync(
      join(import.meta.dir, '..', 'frontend', 'components', 'activity-feed.tsx'),
      'utf8',
    );
    expect(feed).toContain('moreToShow(folds.length, shown)');
    expect(feed).toContain('tabIndex={-1}');
    expect(feed).toMatch(/children\[focusFrom\]/);
  });
});
