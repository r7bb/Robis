import { describe, expect, test } from 'bun:test';
import {
  CARD_MARKS_SHOWN,
  cardMarks,
  type MarkKind,
  timeInColumn,
} from '@robis/web/features/board/card-marks.ts';

/**
 * A card's footer keeps a busy board readable (UI review, finding 12): at
 * most three marks, the most pressing first (past due, blocked, the due
 * day), the rest counted as "+N" with each named in the hint. The time in
 * a column reads as a clock and "10d", "In progress for 10 days" in full.
 */

const NOW = new Date('2026-12-27T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const mark = (kind: MarkKind, said: string = kind) => ({ kind, said });

const footer = await Bun.file(
  new URL('../frontend/features/board/card-footer.tsx', import.meta.url),
).text();

describe('marks on a card', () => {
  test('three show, and the rest are counted and named', () => {
    const { shown, more } = cardMarks([
      mark('comments', '2 comments'),
      mark('due', 'Due Fri'),
      mark('milestone', 'Milestone: Beta'),
      mark('blocked', 'Waiting on REL-2'),
      mark('overdue', '2 days overdue'),
    ]);
    expect(CARD_MARKS_SHOWN).toBe(3);
    expect(shown.map((m) => m.kind)).toEqual(['overdue', 'blocked', 'due']);
    expect(more).toEqual({ count: 2, names: 'Milestone: Beta, 2 comments' });
  });

  test('overdue, then blocked, then the due day lead whatever came first', () => {
    const { shown } = cardMarks([mark('stuck'), mark('due'), mark('target'), mark('blocked')]);
    expect(shown.map((m) => m.kind)).toEqual(['blocked', 'due', 'target']);
  });

  test('a quiet card shows what it has and counts nothing', () => {
    expect(cardMarks([mark('comments')])).toEqual({
      shown: [mark('comments')],
      more: { count: 0, names: '' },
    });
    expect(cardMarks([])).toEqual({ shown: [], more: { count: 0, names: '' } });
  });

  test('the footer draws the cut list and a "+N" named for a screen reader', () => {
    expect(footer).toContain('cardMarks(');
    expect(footer).toContain("t('board.moreMarks'");
    expect(footer).not.toContain('StuckChip');
  });
});

describe('time in a column', () => {
  test('a clock with "10d", and the status and days in full', () => {
    expect(timeInColumn('IN_PROGRESS', daysAgo(10), NOW)).toEqual({
      text: '10d',
      title: 'In progress for 10 days',
    });
    expect(timeInColumn('IN_REVIEW', daysAgo(15), NOW)?.title).toBe('In review for 15 days');
  });

  test('in Spanish, the status named in Spanish', () => {
    expect(timeInColumn('IN_PROGRESS', daysAgo(9), NOW, 'es')).toEqual({
      text: '9 d',
      title: 'En curso desde hace 9 días',
    });
  });

  test('nothing inside a week, in other columns, or with no date', () => {
    expect(timeInColumn('IN_PROGRESS', daysAgo(6), NOW)).toBeNull();
    expect(timeInColumn('TODO', daysAgo(30), NOW)).toBeNull();
    expect(timeInColumn('IN_REVIEW', null, NOW)).toBeNull();
  });

  test('the card shows a clock, never "here"', () => {
    expect(footer).toContain('ClockIcon');
    expect(footer).toContain('timeInColumn(');
  });
});
