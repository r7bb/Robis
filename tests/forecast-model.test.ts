import { describe, expect, test } from 'bun:test';
import {
  basisLine,
  chanceWords,
  cycleChanceLine,
  type Forecast,
  finishLine,
  forecastDay,
  methodLines,
  releaseChanceLine,
} from '@robis/web/features/forecast/forecast-model.ts';

/**
 * What a forecast says on the release page and the cycle bar: two dates in
 * plain words, a chance rounded to what the runs can tell, what it rests
 * on, and with too little history, counts instead of a date.
 */

const TODAY = '2026-12-14';

const base: Forecast = {
  today: TODAY,
  remaining: 12,
  state: 'forecast',
  likelyOn: '2027-01-11',
  surelyOn: '2027-01-25',
  by: '2027-01-15',
  chance: 0.62,
  trials: 2000,
  history: {
    since: '2026-09-21T12:00:00.000Z',
    throughput: [3, 4, 0, 5, 2, 3, 4, 3, 5, 2, 3, 4],
    weeksWithDone: 11,
    minWeeks: 3,
    boards: ['Web'],
  },
};
const of = (changes: Partial<Forecast>, history: Partial<Forecast['history']> = {}): Forecast => ({
  ...base,
  ...changes,
  history: { ...base.history, ...history },
});

describe('the two dates', () => {
  test('likely by the first, almost surely by the second', () => {
    expect(finishLine(base)).toBe('Likely by Mon 11 Jan, almost surely by Mon 25 Jan.');
  });

  test('one date when both are the same day', () => {
    expect(finishLine(of({ surelyOn: '2027-01-11' }))).toBe('Almost surely by Mon 11 Jan.');
  });

  test('far off, the year is said too', () => {
    expect(forecastDay('2027-01-11', TODAY)).toBe('Mon 11 Jan');
    expect(forecastDay('2027-12-13', TODAY)).toBe('Mon 13 Dec 2027');
  });

  test('beyond two years it gives no date', () => {
    expect(finishLine(of({ likelyOn: null, surelyOn: null }))).toBe(
      'Not within two years at the recent pace.',
    );
    expect(finishLine(of({ surelyOn: null }))).toBe(
      'Likely by Mon 11 Jan, though some runs take over two years.',
    );
  });

  test('too little history or nothing open: said plainly, no date', () => {
    expect(finishLine(of({ state: 'too_little_history', likelyOn: null }))).toBe(
      'Too little history to forecast yet.',
    );
    expect(finishLine(of({ state: 'nothing_open', remaining: 0 }))).toBe(
      'Nothing left open to forecast.',
    );
  });
});

describe('chances', () => {
  test('to the nearest five in a hundred, never certain from a sample', () => {
    expect(chanceWords(0.62)).toBe('About a 60% chance');
    expect(chanceWords(0.83)).toBe('About an 85% chance');
    expect(chanceWords(0.8)).toBe('About an 80% chance');
    expect(chanceWords(0.02)).toBe('Under a 5% chance');
    expect(chanceWords(0)).toBe('Under a 5% chance');
    expect(chanceWords(0.98)).toBe('Over a 95% chance');
    expect(chanceWords(1)).toBe('Over a 95% chance');
    expect(chanceWords(0.05)).toBe('About a 5% chance');
  });

  test('a release’s chance by its day, only when it has one still to come', () => {
    expect(releaseChanceLine(base)).toBe('About a 60% chance by its day, Fri 15 Jan.');
    expect(releaseChanceLine(of({ chance: null }))).toBeNull();
    expect(releaseChanceLine(of({ by: null }))).toBeNull();
  });

  test('a cycle’s chance of finishing its open issues by its last day', () => {
    expect(cycleChanceLine(of({ chance: 0.71, by: '2026-12-19' }))).toBe(
      'About a 70% chance of finishing its 12 open issues by Sat 19 Dec.',
    );
    // Short of even odds, it says when it is likely done as well.
    expect(cycleChanceLine(of({ chance: 0.2, by: '2026-12-19' }))).toBe(
      'About a 20% chance of finishing its 12 open issues by Sat 19 Dec; likely by Mon 11 Jan.',
    );
    expect(cycleChanceLine(of({ remaining: 1, chance: 0.9, by: '2026-12-19' }))).toBe(
      'About a 90% chance of finishing its 1 open issue by Sat 19 Dec.',
    );
    expect(cycleChanceLine(of({ state: 'too_little_history', chance: null }))).toBe(
      'Too little history to forecast its 12 open issues yet.',
    );
    expect(cycleChanceLine(of({ state: 'nothing_open', chance: null }))).toBeNull();
  });
});

describe('what it rests on', () => {
  test('how many weeks, on which boards, at what pace', () => {
    expect(basisLine(base)).toBe('Based on 12 weeks of finished work on Web, about 3 a week.');
    expect(basisLine(of({}, { boards: ['Web', 'App'] }))).toBe(
      'Based on 12 weeks of finished work on Web and App, about 3 a week.',
    );
    expect(basisLine(of({}, { boards: ['Web', 'App', 'API'], throughput: [1, 0, 0, 1] }))).toBe(
      'Based on 4 weeks of finished work on 3 boards, under one a week.',
    );
  });

  test('too little history: the weeks with finished work, and how many it needs', () => {
    const little = { state: 'too_little_history' as const, likelyOn: null, chance: null };
    expect(basisLine(of(little, { throughput: [0, 2, 0, 1], weeksWithDone: 2 }))).toBe(
      'Work was finished on Web in 2 weeks of the last 4; a forecast needs 3.',
    );
    expect(basisLine(of(little, { throughput: [0, 0], weeksWithDone: 0 }))).toBe(
      'Nothing finished on Web in the last 2 weeks; a forecast needs 3 weeks with finished work.',
    );
    expect(basisLine(of(little, { throughput: [], weeksWithDone: 0, boards: [] }))).toBe(
      'Nothing finished yet; a forecast needs 3 weeks with finished work.',
    );
  });

  test('the method in two sentences, with the counts it used', () => {
    const [first, second] = methodLines(base, 'release');
    expect(first).toBe(
      'The coming weeks are played out 2,000 times, each week taking the count of issues finished in one of the last 12 weeks, picked at random, until the 12 open issues are done.',
    );
    expect(second).toContain('the share done by its day.');
    expect(methodLines(of({ remaining: 1 }), 'cycle')[0]).toContain('until the open issue is done');
    expect(methodLines(base, 'cycle')[1]).toContain('by its last day');
  });
});
