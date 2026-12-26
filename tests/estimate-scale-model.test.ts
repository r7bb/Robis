import { describe, expect, test } from 'bun:test';
import {
  ESTIMATE_POINTS,
  ESTIMATE_SIZES,
  estimateScaleOf,
  estimateTotal,
  estimateValue,
  isEstimatePoints,
  matchesEstimate,
  pointsOfSize,
  sizeOfPoints,
  updateIssueSchema,
  updateProjectSchema,
} from '@robis/shared';
import { groupEstimate } from '@robis/web/features/board/folded-groups.ts';
import { sortRows } from '@robis/web/features/board/table-sort.ts';
import { matchesFilter } from '@robis/web/lib/board-filter.ts';
import { sortCards } from '@robis/web/lib/board-sort.ts';
import {
  cardEstimate,
  cyclePointsLine,
  pointsChoice,
  pointsChoices,
  pointsLine,
} from '@robis/web/lib/estimate.ts';

/**
 * A board estimates in time, points or sizes. Sizes are kept as points
 * (XS 1, S 2, M 3, L 5, XL 8), so sums are the same either way; an issue
 * keeps both its minutes and its points, and the board reads its own.
 */

describe('sizes and points', () => {
  test('each size is kept as its points, and points show as their size', () => {
    expect(ESTIMATE_POINTS).toEqual([1, 2, 3, 5, 8, 13]);
    expect(ESTIMATE_SIZES.map(({ size, points }) => `${size}=${points}`)).toEqual([
      'XS=1',
      'S=2',
      'M=3',
      'L=5',
      'XL=8',
    ]);
    for (const { size, points } of ESTIMATE_SIZES) {
      expect(pointsOfSize(size)).toBe(points);
      expect(sizeOfPoints(points)).toBe(size);
    }
  });

  test('points no size is kept as show as the largest size below them; none as none', () => {
    expect(sizeOfPoints(13)).toBe('XL');
    expect(sizeOfPoints(4)).toBe('M');
    expect(sizeOfPoints(null)).toBeNull();
    expect(sizeOfPoints(0)).toBeNull();
  });

  test('only the points offered are points', () => {
    for (const points of ESTIMATE_POINTS) expect(isEstimatePoints(points)).toBe(true);
    for (const other of [0, 4, 21, 2.5, '3', null]) expect(isEstimatePoints(other)).toBe(false);
  });

  test('a stored scale is read as itself, anything else as time', () => {
    expect(estimateScaleOf('points')).toBe('points');
    expect(estimateScaleOf('sizes')).toBe('sizes');
    expect(estimateScaleOf('time')).toBe('time');
    expect(estimateScaleOf('hours')).toBe('time');
    expect(estimateScaleOf(undefined)).toBe('time');
  });
});

describe('the board reads its own estimate', () => {
  const both = { estimateMinutes: 90, estimatePoints: 5 };

  test('minutes on a time board, points on a points or sizes board', () => {
    expect(estimateValue(both, 'time')).toBe(90);
    expect(estimateValue(both, 'points')).toBe(5);
    expect(estimateValue(both, 'sizes')).toBe(5);
    expect(estimateValue({ estimateMinutes: 90 }, 'points')).toBeNull();
    expect(estimateValue({ estimatePoints: 3 }, 'time')).toBeNull();
  });

  test('sums add only the board’s own', () => {
    const rows = [both, { estimatePoints: 3 }, { estimateMinutes: 30 }, {}];
    expect(estimateTotal(rows, 'time')).toBe(120);
    expect(estimateTotal(rows, 'points')).toBe(8);
  });

  test('the filter reads points there, and nothing is over an estimate in points', () => {
    const pointed = { estimateMinutes: null, estimatePoints: 3, loggedMinutes: 500 };
    const timed = { estimateMinutes: 60, estimatePoints: null, loggedMinutes: 90 };
    expect(matchesEstimate(pointed, 'set', 'points')).toBe(true);
    expect(matchesEstimate(pointed, 'none', 'points')).toBe(false);
    expect(matchesEstimate(pointed, 'over', 'points')).toBe(false);
    expect(matchesEstimate(timed, 'none', 'sizes')).toBe(true);
    expect(matchesEstimate(timed, 'over', 'sizes')).toBe(false);
    // A time board as before, with or without a scale said.
    expect(matchesEstimate(timed, 'over')).toBe(true);
    expect(matchesEstimate(pointed, 'none')).toBe(true);
  });

  test('the board’s filter passes its scale with the card', () => {
    const card = {
      status: 'TODO' as const,
      priority: 'NONE' as const,
      assigneeId: null,
      estimateMinutes: null,
      estimatePoints: 5,
    };
    expect(matchesFilter({ ...card, estimateScale: 'points' }, { estimate: 'set' })).toBe(true);
    expect(matchesFilter({ ...card, estimateScale: 'time' }, { estimate: 'set' })).toBe(false);
    expect(matchesFilter(card, { estimate: 'none' })).toBe(true);
  });

  test('the estimate order, on the board and in the table, goes by the board’s own', () => {
    const cards = [
      {
        id: 'small',
        priority: 'NONE' as const,
        number: 1,
        estimateMinutes: 600,
        estimatePoints: 1,
      },
      { id: 'big', priority: 'NONE' as const, number: 2, estimateMinutes: 30, estimatePoints: 8 },
      {
        id: 'none',
        priority: 'NONE' as const,
        number: 3,
        estimateMinutes: null,
        estimatePoints: null,
      },
    ];
    expect(sortCards(cards, 'estimate', undefined, 'points').map((c) => c.id)).toEqual([
      'big',
      'small',
      'none',
    ]);
    expect(sortCards(cards, 'estimate').map((c) => c.id)).toEqual(['small', 'big', 'none']);

    const rows = cards.map((card) => ({
      ...card,
      title: card.id,
      status: 'TODO' as const,
      assigneeName: null,
    }));
    const asc = { column: 'estimate', direction: 'asc' } as const;
    expect(sortRows(rows, asc, new Map(), 'sizes').map((r) => r.id)).toEqual([
      'small',
      'big',
      'none',
    ]);
    expect(sortRows(rows, asc).map((r) => r.id)).toEqual(['big', 'small', 'none']);
  });
});

describe('what the board shows', () => {
  test('a card shows points, a size, or logged against estimated on a time board', () => {
    expect(cardEstimate('points', { estimatePoints: 3 })).toEqual({
      text: '3 pts',
      title: 'Estimated at 3 points',
      over: false,
    });
    expect(cardEstimate('points', { estimatePoints: 1 })?.text).toBe('1 pt');
    expect(cardEstimate('sizes', { estimatePoints: 3 })).toEqual({
      text: 'M',
      title: 'Estimated as size M',
      over: false,
    });
    // Its minutes stay out of sight there; time logged still shows without points.
    expect(cardEstimate('points', { estimateMinutes: 180, loggedMinutes: 0 })).toBeNull();
    expect(cardEstimate('sizes', { estimateMinutes: 180, loggedMinutes: 90 })?.text).toBe('1h 30m');
    expect(cardEstimate('time', { estimateMinutes: 180, estimatePoints: 5 })?.text).toBe('~3h');
  });

  test('in Spanish too', () => {
    expect(pointsLine('points', 5, 'es')).toEqual({
      text: '5 ptos',
      title: 'Estimada en 5 puntos',
    });
    expect(pointsLine('sizes', 8, 'es')?.title).toBe('Estimada con talla XL');
    expect(groupEstimate([{ estimatePoints: 1 }], 'es', 'points')?.title).toBe(
      '1 punto estimado en total',
    );
  });

  test('a group’s total, in points on a points or sizes board', () => {
    const rows = [{ estimatePoints: 5 }, { estimatePoints: 8, estimateMinutes: 60 }, {}];
    expect(groupEstimate(rows, 'en', 'sizes')).toEqual({
      text: '13 pts',
      title: '13 points estimated in all',
    });
    expect(groupEstimate(rows, 'en', 'time')?.text).toBe('~1h');
    expect(groupEstimate([{ estimateMinutes: 60 }], 'en', 'points')).toBeNull();
  });

  test('a cycle’s points done of planned', () => {
    expect(cyclePointsLine({ estimatedPoints: 13, estimatedDonePoints: 5 })).toBe(
      ' · 5 of 13 points done',
    );
    expect(cyclePointsLine({ estimatedPoints: 1, estimatedDonePoints: 0 }, 'es')).toBe(
      ' · 0 de 1 punto hecho',
    );
    expect(cyclePointsLine({})).toBe('');
  });

  test('the picker offers the points or the sizes, and shows what is kept', () => {
    expect(pointsChoices('points').map((c) => c.label)).toEqual([
      '1 point',
      '2 points',
      '3 points',
      '5 points',
      '8 points',
      '13 points',
    ]);
    expect(pointsChoices('sizes').map((c) => [c.label, c.points])).toEqual([
      ['XS, extra small', 1],
      ['S, small', 2],
      ['M, medium', 3],
      ['L, large', 5],
      ['XL, extra large', 8],
    ]);
    expect(pointsChoice('points', 13)).toBe(13);
    expect(pointsChoice('sizes', 13)).toBe(8);
    expect(pointsChoice('sizes', 3)).toBe(3);
    expect(pointsChoice('points', null)).toBeNull();
  });
});

describe('what the API takes', () => {
  test('points are one of those offered, or null; anything else is refused', () => {
    for (const points of ESTIMATE_POINTS) {
      expect(updateIssueSchema.safeParse({ estimatePoints: points }).success).toBe(true);
    }
    expect(updateIssueSchema.safeParse({ estimatePoints: null }).success).toBe(true);
    for (const bad of [0, 4, 21, 2.5, '3', 'M']) {
      expect(updateIssueSchema.safeParse({ estimatePoints: bad }).success).toBe(false);
    }
  });

  test('a board’s scale is time, points or sizes', () => {
    for (const scale of ['time', 'points', 'sizes']) {
      expect(updateProjectSchema.safeParse({ estimateScale: scale }).success).toBe(true);
    }
    for (const bad of ['hours', null, 3]) {
      expect(updateProjectSchema.safeParse({ estimateScale: bad }).success).toBe(false);
    }
  });
});
