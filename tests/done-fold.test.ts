import { describe, expect, test } from 'bun:test';
import type { IssueStatus } from '@robis/shared';
import {
  DONE_FOLD_ABOVE,
  DONE_WINDOW_DAYS,
  finishedLongAgo,
  foldDone,
} from '@robis/web/features/board/done-fold.ts';

const NOW = new Date('2026-12-26T12:00:00Z');
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

type Card = { id: string; status: IssueStatus; completedAt?: string | Date | null };

/** `count` done cards, each finished `days` ago, named from `prefix`. */
const doneCards = (count: number, days: number, prefix: string): Card[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${i}`,
    status: 'DONE',
    completedAt: daysAgo(days),
  }));

const ids = (cards: readonly Card[]) => cards.map((card) => card.id);

describe('a done card finished long ago', () => {
  test('is one finished more than the window before now', () => {
    expect(finishedLongAgo({ status: 'DONE', completedAt: daysAgo(15) }, NOW)).toBe(true);
    expect(finishedLongAgo({ status: 'DONE', completedAt: daysAgo(13) }, NOW)).toBe(false);
  });

  test('exactly at the window’s edge it is still recent', () => {
    expect(finishedLongAgo({ status: 'DONE', completedAt: daysAgo(DONE_WINDOW_DAYS) }, NOW)).toBe(
      false,
    );
    const justOver = new Date(NOW.getTime() - DONE_WINDOW_DAYS * DAY - 1);
    expect(finishedLongAgo({ status: 'DONE', completedAt: justOver }, NOW)).toBe(true);
  });

  test('with no finish time, or one that cannot be read, it counts as recent', () => {
    expect(finishedLongAgo({ status: 'DONE' }, NOW)).toBe(false);
    expect(finishedLongAgo({ status: 'DONE', completedAt: null }, NOW)).toBe(false);
    expect(finishedLongAgo({ status: 'DONE', completedAt: 'not a time' }, NOW)).toBe(false);
  });

  test('only a done card folds: an old time on any other status is ignored', () => {
    for (const status of ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'CANCELED'] as const) {
      expect(finishedLongAgo({ status, completedAt: daysAgo(90) }, NOW)).toBe(false);
    }
  });

  test('a window of its own can be given', () => {
    expect(finishedLongAgo({ status: 'DONE', completedAt: daysAgo(4) }, NOW, 3)).toBe(true);
  });
});

describe('folding the Done column', () => {
  test('a long column shows the recent ones and folds the older', () => {
    const cards = [...doneCards(5, 2, 'new'), ...doneCards(20, 30, 'old')];
    const fold = foldDone(cards, { now: NOW });
    expect(ids(fold.shown)).toEqual(ids(doneCards(5, 2, 'new')));
    expect(fold.folded).toHaveLength(20);
    expect(fold.folded.every((card) => card.id.startsWith('old'))).toBe(true);
  });

  test('the other columns are left whole, in the order given', () => {
    const cards: Card[] = [
      { id: 'a', status: 'TODO' },
      ...doneCards(DONE_FOLD_ABOVE + 1, 40, 'old'),
      { id: 'b', status: 'IN_PROGRESS' },
      { id: 'c', status: 'CANCELED', completedAt: daysAgo(40) },
      { id: 'd', status: 'DONE', completedAt: daysAgo(1) },
    ];
    expect(ids(foldDone(cards, { now: NOW }).shown)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('a column at the threshold or under is never folded, however old', () => {
    const cards = doneCards(DONE_FOLD_ABOVE, 365, 'old');
    const fold = foldDone(cards, { now: NOW });
    expect(fold.shown).toHaveLength(DONE_FOLD_ABOVE);
    expect(fold.folded).toEqual([]);
  });

  test('one over the threshold folds, counting only done cards', () => {
    const others: Card[] = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, status: 'TODO' }));
    expect(
      foldDone([...others, ...doneCards(DONE_FOLD_ABOVE, 60, 'o')], { now: NOW }).folded,
    ).toEqual([]);
    expect(foldDone(doneCards(DONE_FOLD_ABOVE + 1, 60, 'o'), { now: NOW }).folded).toHaveLength(
      DONE_FOLD_ABOVE + 1,
    );
  });

  test('a filter that narrows the board to a few done issues shows every one', () => {
    // The board folds what the filter left: a few old ones are all shown.
    const narrowed = doneCards(3, 200, 'mine');
    expect(foldDone(narrowed, { now: NOW }).shown).toEqual(narrowed);
  });

  test('a card moved into Done just now, with no finish time yet, stays in view', () => {
    const cards = [...doneCards(20, 30, 'old'), { id: 'moved', status: 'DONE' as const }];
    const fold = foldDone(cards, { now: NOW });
    expect(ids(fold.shown)).toEqual(['moved']);
  });

  test('a card moved out of Done is no longer folded', () => {
    const cards = doneCards(20, 30, 'old');
    const movedOut = cards.map((card) =>
      card.id === 'old0' ? { ...card, status: 'IN_PROGRESS' as const, completedAt: null } : card,
    );
    const fold = foldDone(movedOut, { now: NOW });
    expect(ids(fold.shown)).toEqual(['old0']);
    expect(fold.folded).toHaveLength(19);
  });

  test('before the clock is read (the first paint) nothing is folded', () => {
    const cards = doneCards(30, 30, 'old');
    expect(foldDone(cards, { now: null }).folded).toEqual([]);
  });

  test('the window and threshold can be given', () => {
    const cards = [...doneCards(2, 5, 'mid'), ...doneCards(2, 1, 'new')];
    const fold = foldDone(cards, { now: NOW, windowDays: 3, above: 3 });
    expect(ids(fold.shown)).toEqual(['new0', 'new1']);
    expect(ids(fold.folded)).toEqual(['mid0', 'mid1']);
  });

  test('times as Date objects fold the same as text', () => {
    const cards = doneCards(DONE_FOLD_ABOVE + 1, 30, 'old').map((card) => ({
      ...card,
      completedAt: new Date(card.completedAt as string),
    }));
    expect(foldDone(cards, { now: NOW }).folded).toHaveLength(DONE_FOLD_ABOVE + 1);
  });

  test('the cards given are left as they were, and every card lands in one list', () => {
    const cards = [...doneCards(10, 1, 'new'), ...doneCards(10, 30, 'old')];
    const before = structuredClone(cards);
    const fold = foldDone(cards, { now: NOW });
    expect(cards).toEqual(before);
    expect(fold.shown.length + fold.folded.length).toBe(cards.length);
    expect(fold.shown).not.toBe(cards);
  });
});
