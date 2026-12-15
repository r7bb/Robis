import { describe, expect, test } from 'bun:test';
import {
  ALMOST_SURELY,
  addDays,
  chanceWithin,
  daysThrough,
  forecast,
  historyWeeks,
  LIKELY,
  percentileDays,
  seededRandom,
  seedOf,
  simulate,
  throughputSeries,
  WEEK_MS,
  weeksWithDone,
} from '@robis/api/forecast';
import { FORECAST_HORIZON_WEEKS, FORECAST_TRIALS, FORECAST_WEEKS } from '@robis/shared';

/**
 * Forecasting, without a database: the weekly history, the seeded runs, the
 * percentiles and the chance by a day. Done when: the same seed always gives
 * the same answer; zero throughput, scope larger than the whole history and
 * weeks with nothing finished are all handled without inventing a number;
 * and too little history gives no forecast at all.
 */

const NOW = new Date('2026-12-14T12:00:00Z');
const weeksBefore = (weeks: number) => new Date(NOW.getTime() - weeks * WEEK_MS);

/** A generator that always draws the same index, for hand-worked runs. */
const always = (value: number) => () => value;

describe('a seeded generator', () => {
  test('the same seed gives the same numbers, another seed others', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const first = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(first);
    const c = seededRandom(43);
    expect(Array.from({ length: 5 }, c)).not.toEqual(first);
  });

  test('numbers fall in [0, 1) and spread across it', () => {
    const random = seededRandom(7);
    const draws = Array.from({ length: 10_000 }, random);
    expect(Math.min(...draws)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...draws)).toBeLessThan(1);
    const mean = draws.reduce((sum, n) => sum + n, 0) / draws.length;
    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
  });

  test('a seed from text is stable and differs by day', () => {
    expect(seedOf('release:2026-12-14')).toBe(seedOf('release:2026-12-14'));
    expect(seedOf('release:2026-12-14')).not.toBe(seedOf('release:2026-12-15'));
    expect(seedOf('')).toBeGreaterThanOrEqual(0);
  });
});

describe('the weeks of history', () => {
  test('twelve at most, a part week counted whole, none before the start', () => {
    expect(historyWeeks(weeksBefore(40), NOW)).toBe(FORECAST_WEEKS);
    expect(historyWeeks(weeksBefore(12), NOW)).toBe(12);
    expect(historyWeeks(weeksBefore(4.2), NOW)).toBe(5);
    expect(historyWeeks(weeksBefore(0.1), NOW)).toBe(1);
    expect(historyWeeks(NOW, NOW)).toBe(0);
    expect(historyWeeks(weeksBefore(-1), NOW)).toBe(0);
  });

  test('counts land by weeks ago, oldest first, the last the last seven days', () => {
    const series = throughputSeries(
      [
        { weeksAgo: 0, count: 3 },
        { weeksAgo: 2, count: 1 },
        { weeksAgo: -1, count: 2 }, // a moment ahead, on another clock
        { weeksAgo: 9, count: 5 }, // further back than the weeks asked for
      ],
      4,
    );
    expect(series).toEqual([0, 1, 0, 5]);
  });

  test('weeks with nothing finished stay as zeros and are not counted as weeks with work', () => {
    const series = throughputSeries([{ weeksAgo: 1, count: 2 }], 5);
    expect(series).toEqual([0, 0, 0, 2, 0]);
    expect(weeksWithDone(series)).toBe(1);
    expect(weeksWithDone([])).toBe(0);
  });
});

describe('the runs', () => {
  test('a steady pace finishes on the day it works out to', () => {
    // Four a week, every week: eight take exactly two weeks, ten take two and a half.
    const random = seededRandom(1);
    expect(simulate({ remaining: 8, throughput: [4, 4, 4], trials: 3, random })).toEqual([
      14, 14, 14,
    ]);
    expect(simulate({ remaining: 10, throughput: [4], trials: 1, random })[0]).toBe(14 + 4);
    // One of seven in a week of seven is a day; a run never takes less than one.
    expect(simulate({ remaining: 1, throughput: [7], trials: 1, random })[0]).toBe(1);
    expect(simulate({ remaining: 1, throughput: [70], trials: 1, random })[0]).toBe(1);
  });

  test('each week is drawn from the history: the first week, or the last', () => {
    const history = [1, 10];
    expect(simulate({ remaining: 10, throughput: history, trials: 1, random: always(0) })).toEqual([
      70,
    ]);
    expect(
      simulate({ remaining: 10, throughput: history, trials: 1, random: always(0.99) }),
    ).toEqual([7]);
  });

  test('weeks with no completions are drawn too, and only slow the run', () => {
    const quiet = simulate({
      remaining: 6,
      throughput: [0, 0, 3],
      trials: 500,
      random: seededRandom(3),
    });
    const busy = simulate({ remaining: 6, throughput: [3], trials: 500, random: seededRandom(3) });
    expect(quiet.every(Number.isFinite)).toBe(true);
    expect(percentileDays(quiet, LIKELY)).toBeGreaterThan(percentileDays(busy, LIKELY));
  });

  test('nothing open takes no time; nothing ever finished never finishes', () => {
    expect(simulate({ remaining: 0, throughput: [], trials: 4, random: always(0) })).toEqual([
      0, 0, 0, 0,
    ]);
    expect(simulate({ remaining: 3, throughput: [0, 0, 0], trials: 2, random: always(0) })).toEqual(
      [Infinity, Infinity],
    );
  });

  test('more open than the whole history still gives an answer, past its length', () => {
    // Twelve weeks finished 12 in all; 60 open takes about five times as long.
    const history = new Array<number>(12).fill(1);
    const days = simulate({ remaining: 60, throughput: history, trials: 50, random: always(0) });
    expect(days[0]).toBe(60 * 7);
  });

  test('a run past the horizon is counted as not finishing', () => {
    const days = simulate({
      remaining: FORECAST_HORIZON_WEEKS + 1,
      throughput: [1],
      trials: 2,
      random: always(0),
    });
    expect(days).toEqual([Infinity, Infinity]);
    expect(
      simulate({ remaining: 5, throughput: [1], trials: 1, horizonWeeks: 4, random: always(0) }),
    ).toEqual([Infinity]);
  });

  test('runs come back sorted, shortest first', () => {
    const days = simulate({
      remaining: 9,
      throughput: [1, 2, 5, 8],
      trials: 200,
      random: seededRandom(11),
    });
    expect(days).toEqual([...days].sort((a, b) => a - b));
    expect(days.length).toBe(200);
  });
});

describe('percentiles and chances', () => {
  const days = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  test('nearest rank: at least that share took this long or less', () => {
    expect(percentileDays(days, LIKELY)).toBe(5);
    expect(percentileDays(days, ALMOST_SURELY)).toBe(9);
    expect(percentileDays(days, 1)).toBe(10);
    expect(percentileDays(days, 0)).toBe(1);
    expect(percentileDays([4], ALMOST_SURELY)).toBe(4);
    expect(percentileDays([3, Infinity], ALMOST_SURELY)).toBe(Infinity);
    expect(() => percentileDays([], LIKELY)).toThrow(RangeError);
  });

  test('the chance within some days is the share of runs done by then', () => {
    expect(chanceWithin(days, 0)).toBe(0);
    expect(chanceWithin(days, 3)).toBe(0.3);
    expect(chanceWithin(days, 10)).toBe(1);
    expect(chanceWithin([2, Infinity], 400)).toBe(0.5);
    expect(chanceWithin([], 5)).toBe(0);
  });

  test('calendar days add up and count both ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysThrough('2026-12-14', '2026-12-14')).toBe(1);
    expect(daysThrough('2026-12-14', '2026-12-20')).toBe(7);
    // Across the clocks going forward, still whole days.
    expect(daysThrough('2027-03-27', '2027-03-29')).toBe(3);
  });
});

describe('the whole forecast', () => {
  const today = '2026-12-14';

  test('the same seed gives the same forecast, every time', () => {
    const ask = () =>
      forecast({
        remaining: 20,
        throughput: [2, 0, 5, 3, 4, 1, 6, 2, 0, 3, 4, 5],
        today,
        by: '2027-01-10',
        random: seededRandom(seedOf(`r1:${today}`)),
      });
    const first = ask();
    expect(ask()).toEqual(first);
    expect(first.state).toBe('forecast');
    expect(first.likelyOn! <= first.surelyOn!).toBe(true);
    expect(first.chance).toBeGreaterThan(0);
    expect(first.chance).toBeLessThan(1);
  });

  test('a steady pace gives dates worked out by hand', () => {
    const answer = forecast({
      remaining: 8,
      throughput: [4, 4, 4],
      today,
      by: '2026-12-20',
      random: seededRandom(5),
    });
    // Fourteen days, today the first: done on the 27th; a week is not enough.
    expect(answer).toEqual({
      state: 'forecast',
      likelyOn: '2026-12-27',
      surelyOn: '2026-12-27',
      chance: 0,
    });
    expect(
      forecast({ remaining: 8, throughput: [4, 4, 4], today, by: '2026-12-27', random: always(0) })
        .chance,
    ).toBe(1);
  });

  test('fewer than three weeks that finished anything: no forecast, no number', () => {
    for (const throughput of [[], [5], [5, 0, 0, 0, 7], [0, 0, 0, 0]]) {
      expect(
        forecast({ remaining: 4, throughput, today, by: '2027-01-01', random: always(0) }),
      ).toEqual({ state: 'too_little_history', likelyOn: null, surelyOn: null, chance: null });
    }
    expect(
      forecast({ remaining: 4, throughput: [1, 0, 1, 1], today, by: null, random: always(0) })
        .state,
    ).toBe('forecast');
  });

  test('nothing open says so, whatever the history', () => {
    expect(forecast({ remaining: 0, throughput: [], today, by: today, random: always(0) })).toEqual(
      { state: 'nothing_open', likelyOn: null, surelyOn: null, chance: null },
    );
  });

  test('no chance is given for a day already past, or no day', () => {
    const base = { remaining: 4, throughput: [2, 2, 2], today, random: always(0) };
    expect(forecast({ ...base, by: '2026-12-13' }).chance).toBeNull();
    expect(forecast({ ...base, by: null }).chance).toBeNull();
    expect(forecast({ ...base, by: today }).chance).toBe(0);
  });

  test('so much open that it never finishes within two years: dates left empty', () => {
    const answer = forecast({
      remaining: 5_000,
      throughput: [1, 2, 1],
      today,
      by: '2027-06-01',
      random: seededRandom(9),
    });
    expect(answer).toEqual({ state: 'forecast', likelyOn: null, surelyOn: null, chance: 0 });
  });

  test('two thousand runs by default, and quick', () => {
    const started = performance.now();
    const days = simulate({
      remaining: 300,
      throughput: [0, 1, 0, 2, 0, 1, 0, 0, 3, 0, 1, 0],
      random: seededRandom(2),
    });
    expect(days.length).toBe(FORECAST_TRIALS);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
