import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildThemes,
  clusterItems,
  LEXICAL_THRESHOLD,
  lexicalPairs,
  relationKey,
  representative,
  type SignalItem,
  type SignalRequest,
  type SimilarPair,
  signalTokens,
  THEME_MIN_REQUESTS,
  TREND_DAYS,
  trendOf,
  withoutCopies,
} from '@robis/api/signals-cluster';
import { parsePairs } from '@robis/api/suggestions';

/**
 * Signals' grouping, without a database: the words compared, the pairs
 * found, the greedy groups, the name, the trend, and the threshold's
 * measurement on `robis-ml`'s labelled sets.
 */

const DAY = 86_400_000;
const item = (id: string, text: string, weight = 1): SignalItem => ({ id, text, weight });
const ids = (items: readonly SignalItem[], groups: number[][]) =>
  groups.map((group) => group.map((index) => items[index]!.id));

describe('signalTokens', () => {
  test('lower cases, drops accents, punctuation and stop words', () => {
    expect(signalTokens('Please add Exportación to the CSV!')).toEqual(['exportacion', 'csv']);
  });

  test('takes plural and past endings off, so word forms meet', () => {
    expect(signalTokens('exports exported exporting')).toEqual(['export', 'export', 'export']);
    expect(signalTokens('crashes boxes queries')).toEqual(['crash', 'box', 'query']);
  });

  test('keeps words whose ending is their own', () => {
    expect(signalTokens('status access bus')).toEqual(['status', 'access', 'bus']);
  });

  test('reads a curly apostrophe as a straight one', () => {
    expect(signalTokens('It doesn’t load')).toEqual(['load']);
  });

  test('a title of nothing but stop words or marks has no words', () => {
    expect(signalTokens('')).toEqual([]);
    expect(signalTokens('Please, can we add the…?')).toEqual([]);
  });
});

describe('lexicalPairs', () => {
  test('no texts, or one, have no pairs', () => {
    expect(lexicalPairs([], 0)).toEqual([]);
    expect(lexicalPairs(['Dark mode'], 0)).toEqual([]);
  });

  test('the same title twice is alike in full', () => {
    expect(lexicalPairs(['Dark mode', 'dark  MODE'], LEXICAL_THRESHOLD)).toEqual([
      { a: 0, b: 1, score: 1 },
    ]);
  });

  test('titles sharing no word are never scored', () => {
    expect(lexicalPairs(['Dark mode', 'CSV export', 'Slow search'], 0)).toEqual([]);
  });

  test('titles of only stop words match nothing, not even each other', () => {
    expect(lexicalPairs(['Please add', 'please add', 'Dark mode'], 0)).toEqual([]);
  });

  test('a paraphrase clears the threshold and an unrelated title does not', () => {
    const pairs = lexicalPairs(
      [
        'CSV export times out on large boards',
        'Exporting to CSV times out for big boards',
        'Dark mode for the board',
      ],
      LEXICAL_THRESHOLD,
    );
    expect(pairs.map(({ a, b }) => [a, b])).toEqual([[0, 1]]);
  });

  test('a score exactly at the threshold counts, a hair above it does not', () => {
    const texts = ['Dark mode on phones', 'Dark mode on tablets', 'Dark theme'];
    const all = lexicalPairs(texts, 0);
    const first = all[0]!;
    expect(first.score).toBeGreaterThan(0);
    expect(lexicalPairs(texts, first.score)).toContainEqual(first);
    expect(lexicalPairs(texts, first.score + 1e-6)).not.toContainEqual(first);
  });

  test('pairs come lower index first, in index order, the same every time', () => {
    const texts = ['dark mode', 'mode dark please', 'dark theme', 'theme mode'];
    const once = lexicalPairs(texts, 0);
    expect(lexicalPairs(texts, 0)).toEqual(once);
    for (const { a, b } of once) expect(a).toBeLessThan(b);
    const order = once.map(({ a, b }) => a * texts.length + b);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  test('scores stay between 0 and 1', () => {
    const texts = ['Search is slow', 'search slow slow slow', 'Slow search on big boards'];
    for (const { score } of lexicalPairs(texts, 0)) {
      expect(score).toBeGreaterThan(0);
      expect(score).toBeLessThanOrEqual(1);
    }
  });

  test('three thousand titles take well under a second or two', () => {
    const topics = ['export', 'login', 'search', 'invoice', 'theme', 'upload', 'calendar', 'sync'];
    const verbs = ['fails', 'slow', 'broken', 'missing', 'wrong', 'times out', 'crashes'];
    const places = ['phone', 'board', 'settings', 'inbox', 'report', 'admin', 'email'];
    const texts = Array.from(
      { length: 3000 },
      (_, n) => `${topics[n % 8]} ${verbs[n % 7]} on ${places[(n * 3) % 7]} ${n}`,
    );
    const started = performance.now();
    const pairs = lexicalPairs(texts, LEXICAL_THRESHOLD);
    const groups = clusterItems(
      texts.map((text, n) => item(`i${n}`, text)),
      pairs,
      LEXICAL_THRESHOLD,
    );
    expect(groups.flat()).toHaveLength(3000);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('clusterItems', () => {
  test('nothing to group is no groups', () => {
    expect(clusterItems([], [], 0.5)).toEqual([]);
  });

  test('with no pairs each item is its own group, most asked for first, ties by id', () => {
    const items = [item('b', 'x', 1), item('c', 'y', 3), item('a', 'z', 1)];
    expect(ids(items, clusterItems(items, [], 0.5))).toEqual([['c'], ['a'], ['b']]);
  });

  test('a group forms around its most asked for item', () => {
    const items = [item('a', 'one', 1), item('b', 'two', 5), item('c', 'three', 2)];
    const pairs: SimilarPair[] = [
      { a: 0, b: 1, score: 0.8 },
      { a: 1, b: 2, score: 0.6 },
    ];
    expect(ids(items, clusterItems(items, pairs, 0.5))).toEqual([['b', 'c', 'a']]);
  });

  test('likeness does not chain: A like B like C leaves C out unless it is like A', () => {
    const items = [item('a', 'one', 3), item('b', 'two', 2), item('c', 'three', 1)];
    const pairs: SimilarPair[] = [
      { a: 0, b: 1, score: 0.7 },
      { a: 1, b: 2, score: 0.9 },
    ];
    expect(ids(items, clusterItems(items, pairs, 0.5))).toEqual([['a', 'b'], ['c']]);
  });

  test('a pair below the threshold joins nothing; one exactly at it does', () => {
    const items = [item('a', 'one', 2), item('b', 'two'), item('c', 'three')];
    const pairs: SimilarPair[] = [
      { a: 0, b: 1, score: 0.5 },
      { a: 0, b: 2, score: 0.4999 },
    ];
    expect(ids(items, clusterItems(items, pairs, 0.5))).toEqual([['a', 'b'], ['c']]);
  });

  test('pairs naming itself, an index out of range or a score that is not a number are ignored', () => {
    const items = [item('a', 'one', 2), item('b', 'two')];
    const pairs: SimilarPair[] = [
      { a: 0, b: 0, score: 1 },
      { a: 0, b: 5, score: 1 },
      { a: -1, b: 1, score: 1 },
      { a: 0, b: 1, score: Number.NaN },
    ];
    expect(ids(items, clusterItems(items, pairs, 0.5))).toEqual([['a'], ['b']]);
  });

  test('the order of items and of pairs makes no difference', () => {
    const items = [
      item('a', 'one', 2),
      item('b', 'two', 2),
      item('c', 'three', 1),
      item('d', 'four', 1),
      item('e', 'five', 4),
    ];
    const pairs: SimilarPair[] = [
      { a: 0, b: 2, score: 0.6 },
      { a: 1, b: 3, score: 0.6 },
      { a: 0, b: 1, score: 0.6 },
      { a: 3, b: 4, score: 0.9 },
    ];
    const grouped = ids(items, clusterItems(items, pairs, 0.5));

    // The same items in reverse, each pair's indices moved with them, and the pairs reversed.
    const flipped = [...items].reverse();
    const moved = [...pairs]
      .reverse()
      .map(({ a, b, score }) => ({ a: items.length - 1 - b, b: items.length - 1 - a, score }));
    expect(ids(flipped, clusterItems(flipped, moved, 0.5))).toEqual(grouped);
    expect(grouped).toEqual([
      ['e', 'd'],
      ['a', 'b', 'c'],
    ]);
  });

  test('every item lands in exactly one group', () => {
    const texts = ['dark mode', 'dark mode phone', 'mode dark', 'csv export', 'export csv slow'];
    const items = texts.map((text, n) => item(`i${n}`, text, n % 2));
    const groups = clusterItems(items, lexicalPairs(texts, 0.2), 0.2);
    expect(groups.flat().sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('representative', () => {
  const items = [item('a', 'Dark mode please', 1), item('b', 'Dark mode', 1), item('c', 'Dark', 1)];

  test('a group of one is named by its one item', () => {
    expect(representative(items, [2], [])).toBe(2);
  });

  test('the member most like the rest names the group', () => {
    const pairs: SimilarPair[] = [
      { a: 0, b: 1, score: 0.9 },
      { a: 1, b: 2, score: 0.6 },
      { a: 0, b: 2, score: 0.2 },
    ];
    expect(representative(items, [0, 1, 2], pairs)).toBe(1);
  });

  test('ties go to the most asked for, then the shortest title, then the id', () => {
    const tied: SimilarPair[] = [{ a: 0, b: 1, score: 0.7 }];
    expect(representative(items, [0, 1], tied)).toBe(1);
    const heavier = [item('a', 'Dark mode please', 3), items[1]!];
    expect(representative(heavier, [0, 1], tied)).toBe(0);
    const same = [item('z', 'Dark', 1), item('y', 'Dark', 1)];
    expect(representative(same, [0, 1], [{ a: 0, b: 1, score: 1 }])).toBe(1);
  });

  test('pairs reaching outside the group do not count', () => {
    const pairs: SimilarPair[] = [
      { a: 0, b: 1, score: 0.5 },
      { a: 0, b: 2, score: 0.9 },
    ];
    // Without c, a and b tie, and b has the shorter title.
    expect(representative(items, [0, 1], pairs)).toBe(1);
  });
});

describe('trendOf', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const ago = (days: number) => new Date(now.getTime() - days * DAY);

  test('nothing asked is not rising', () => {
    expect(trendOf([], now)).toEqual({ recent: 0, previous: 0, rising: false });
  });

  test('exactly now is recent; exactly 14 days ago is the window before', () => {
    expect(trendOf([now, ago(TREND_DAYS)], now)).toEqual({ recent: 1, previous: 1, rising: false });
  });

  test('just inside 28 days counts as before; exactly 28, older, and later than now do not', () => {
    const dates = [ago(2 * TREND_DAYS - 0.001), ago(2 * TREND_DAYS), ago(40), ago(-1)];
    expect(trendOf(dates, now)).toEqual({ recent: 0, previous: 1, rising: false });
  });

  test('more in the last 14 days than the 14 before is rising; as many is not', () => {
    expect(trendOf([ago(1), ago(2), ago(20)], now).rising).toBe(true);
    expect(trendOf([ago(1), ago(20)], now).rising).toBe(false);
    expect(trendOf([ago(1)], now).rising).toBe(true);
  });
});

describe('buildThemes', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const at = (days: number) => new Date(now.getTime() - days * DAY);
  const asked = (issueId: string, customerId: string, days: number): SignalRequest => ({
    issueId,
    customerId,
    createdAt: at(days),
  });

  test('no groups or no requests are no themes', () => {
    expect(buildThemes([], [], [], [], now)).toEqual([]);
    expect(buildThemes([item('a', 'x')], [[0]], [], [], now)).toEqual([]);
  });

  test(`a theme needs ${THEME_MIN_REQUESTS} requests; one is not a pattern`, () => {
    const items = [item('a', 'Dark mode'), item('b', 'CSV export', 2)];
    const requests = [asked('a', 'acme', 1), asked('b', 'acme', 1), asked('b', 'globex', 2)];
    const themes = buildThemes(items, [[1], [0]], [], requests, now);
    expect(themes.map((theme) => theme.label)).toEqual(['CSV export']);
  });

  test('counts requests and distinct customers, and finds the newest', () => {
    const items = [item('a', 'Dark mode', 2), item('b', 'Dark theme please', 1)];
    const requests = [asked('a', 'acme', 3), asked('a', 'globex', 20), asked('b', 'acme', 1)];
    const [theme] = buildThemes(items, [[0, 1]], [{ a: 0, b: 1, score: 0.6 }], requests, now);
    expect(theme).toEqual({
      label: 'Dark mode',
      issueIds: ['a', 'b'],
      requests: 3,
      customers: 2,
      newestAt: at(1),
      recent: 2,
      previous: 1,
      rising: true,
    });
  });

  test('the name comes first among its issues, even when it is not the anchor', () => {
    const items = [item('a', 'Exports', 3), item('b', 'CSV export', 1), item('c', 'Export CSV', 1)];
    const pairs: SimilarPair[] = [
      { a: 0, b: 1, score: 0.5 },
      { a: 0, b: 2, score: 0.5 },
      { a: 1, b: 2, score: 0.9 },
    ];
    const requests = [asked('a', 'x', 1), asked('b', 'y', 1), asked('c', 'z', 1)];
    const [theme] = buildThemes(items, [[0, 1, 2]], pairs, requests, now);
    expect(theme!.label).toBe('CSV export');
    expect(theme!.issueIds).toEqual(['b', 'a', 'c']);
  });

  test('most requests first, then most customers, then newest, then by name', () => {
    const items = ['w', 'x', 'y', 'z'].map((id) => item(id, `Theme ${id}`));
    const requests = [
      asked('w', 'one', 5),
      asked('w', 'one', 5),
      asked('x', 'one', 5),
      asked('x', 'two', 5),
      asked('y', 'one', 2),
      asked('y', 'two', 2),
      asked('z', 'one', 2),
      asked('z', 'two', 2),
    ];
    const themes = buildThemes(items, [[0], [1], [2], [3]], [], requests, now);
    expect(themes.map((theme) => theme.label)).toEqual([
      'Theme y',
      'Theme z',
      'Theme x',
      'Theme w',
    ]);
  });
});

describe('withoutCopies', () => {
  const at = (day: number) => new Date(Date.UTC(2026, 11, day));
  const asked = (issueId: string, customerId: string, day: number): SignalRequest => ({
    issueId,
    customerId,
    createdAt: at(day),
  });

  test('with nothing related every request counts', () => {
    const requests = [asked('a', 'acme', 1), asked('b', 'acme', 2)];
    expect(withoutCopies(requests, new Set())).toEqual(requests);
  });

  test('a later request by the same customer on a related issue is a copy', () => {
    const original = asked('a', 'acme', 1);
    const copy = asked('t', 'acme', 5);
    const other = asked('t', 'globex', 5);
    const related = new Set([relationKey('t', 'a')]);
    expect(withoutCopies([copy, other, original], related)).toEqual([other, original]);
  });

  test('another customer, or an issue not related, is not a copy', () => {
    const requests = [asked('a', 'acme', 1), asked('b', 'acme', 2), asked('t', 'globex', 3)];
    expect(withoutCopies(requests, new Set([relationKey('a', 't')]))).toEqual(requests);
  });

  test('at the same moment the lower issue id is the one kept, whatever the order', () => {
    const one = asked('a', 'acme', 1);
    const two = asked('b', 'acme', 1);
    const related = new Set([relationKey('b', 'a')]);
    expect(withoutCopies([two, one], related)).toEqual([one]);
    expect(withoutCopies([one, two], related)).toEqual([one]);
  });

  test('relationKey reads the same either way round', () => {
    expect(relationKey('x', 'y')).toBe(relationKey('y', 'x'));
  });
});

describe('parsePairs', () => {
  const ok = { pairs: [{ a: 0, b: 2, score: 0.7 }], threshold: 0.55, model: 'minilm' };

  test('takes a well-formed answer', () => {
    expect(parsePairs(ok, 3)).toEqual({
      pairs: [{ a: 0, b: 2, score: 0.7 }],
      threshold: 0.55,
      model: 'embeddings',
    });
  });

  test('an answer without a threshold, pairs or a known model is no answer', () => {
    expect(parsePairs(null, 3)).toBeNull();
    expect(parsePairs({ ...ok, threshold: 2 }, 3)).toBeNull();
    expect(parsePairs({ ...ok, pairs: 'x' }, 3)).toBeNull();
    expect(parsePairs({ ...ok, model: 'gpt' }, 3)).toBeNull();
  });

  test('drops pairs out of range, backwards, on itself or under the threshold', () => {
    const pairs = [
      { a: 0, b: 3, score: 0.9 },
      { a: 2, b: 1, score: 0.9 },
      { a: 1, b: 1, score: 0.9 },
      { a: 0, b: 1, score: 0.5 },
      { a: 0.5, b: 1, score: 0.9 },
      { a: 1, b: 2, score: 0.55 },
      null,
    ];
    expect(parsePairs({ ...ok, pairs }, 3)?.pairs).toEqual([{ a: 1, b: 2, score: 0.55 }]);
  });
});

/**
 * The threshold, measured as `robis-ml` measures its own: pair precision
 * and recall of each query against the corpus, on the dev half, best F1,
 * ties to the stricter. Both labelled sets' dev halves pick it; if a change
 * to the words or the weights moves the best, this fails and the number
 * in `cluster.ts` needs measuring again.
 */
describe('the word-overlap threshold', () => {
  const sets = join(import.meta.dir, '..', 'robis-ml', 'robis_ml', 'datasets');
  type Query = { id: string; title: string; duplicates?: string[]; split?: string };
  type Labelled = { corpus: { id: string; title: string }[]; queries: Query[] };

  function load(name: 'first' | 'second'): Labelled {
    if (name === 'first') return JSON.parse(readFileSync(join(sets, 'duplicates.json'), 'utf8'));
    const set = JSON.parse(readFileSync(join(sets, 'independent', 'independent.json'), 'utf8'));
    const split = JSON.parse(readFileSync(join(sets, 'independent', 'split.json'), 'utf8'));
    return {
      corpus: set.corpus,
      queries: set.queries.map((query: Query) => ({ ...query, split: split[query.id] })),
    };
  }

  function bestOnDev({ corpus, queries }: Labelled) {
    const texts = [...corpus.map((issue) => issue.title), ...queries.map((query) => query.title)];
    const scores = new Map(lexicalPairs(texts, 0).map((p) => [`${p.a}:${p.b}`, p.score]));
    let best = { threshold: 0, f1: -1 };
    for (let step = 3; step <= 14; step += 1) {
      const threshold = step / 20;
      let found = 0;
      let shown = 0;
      let wanted = 0;
      queries.forEach((query, q) => {
        if (query.split !== 'dev') return;
        const duplicates = new Set(query.duplicates ?? []);
        wanted += duplicates.size;
        corpus.forEach((issue, c) => {
          if ((scores.get(`${c}:${corpus.length + q}`) ?? 0) < threshold - 1e-9) return;
          shown += 1;
          if (duplicates.has(issue.id)) found += 1;
        });
      });
      const precision = shown ? found / shown : 0;
      const recall = wanted ? found / wanted : 0;
      const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
      // The sweep runs upwards, so ">=" keeps the stricter of two equal scores.
      if (f1 >= best.f1) best = { threshold, f1 };
    }
    return best;
  }

  test('is the best F1 on the first labelled set’s dev half', () => {
    expect(bestOnDev(load('first')).threshold).toBeCloseTo(LEXICAL_THRESHOLD, 9);
  });

  test('and the second labelled set’s dev half agrees', () => {
    expect(bestOnDev(load('second')).threshold).toBeCloseTo(LEXICAL_THRESHOLD, 9);
  });
});
