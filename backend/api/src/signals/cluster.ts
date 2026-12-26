/**
 * Signals: customer requests grouped by what they are about, so a team sees
 * which problems keep coming up. Pure logic, no database and no network.
 *
 * Each item is one issue customers asked for, by its title. Two items are
 * alike when their similarity clears a threshold: the ML service's, when it
 * answers, or the word overlap below when it does not. Items are grouped
 * greedily around the most asked for, so a group never chains through a
 * series of near misses into something unrelated.
 */

/** One issue customers asked for, as clustering sees it. */
export type SignalItem = {
  id: string;
  /** What it is about: the issue's title. */
  text: string;
  /** How many requests it carries: the most asked for anchor a theme first. */
  weight: number;
};

/** Two items, by index into the list clustered, and how alike they are (0 to 1). */
export type SimilarPair = { a: number; b: number; score: number };

/**
 * The word-overlap threshold: two titles are alike at or above this TF-IDF
 * cosine. Chosen by the rule `robis-ml` uses for its own: the best pair F1
 * on the dev half of its labelled duplicate set, ties to the stricter. That
 * gave 0.45 (F1 0.71, precision 0.83, recall 0.63), and the second labelled
 * set's dev half agreed (0.45, F1 0.56). Read after, on the test halves:
 * F1 0.67 (precision 0.78, recall 0.58) and 0.62 (precision 0.94, recall
 * 0.46). The first test half preferred 0.40 by 0.04, a pair or two. Small,
 * self-written sets of clean titles: an illustration, not a benchmark.
 * `tests/signals-cluster.test.ts` reruns the dev sweep and fails if it
 * stops agreeing.
 */
export const LEXICAL_THRESHOLD = 0.45;

/** A theme needs at least this many requests to be shown: one is not a pattern. */
export const THEME_MIN_REQUESTS = 2;

/** The window a trend compares: the last 14 days against the 14 before. */
export const TREND_DAYS = 14;

const DAY_MS = 86_400_000;

/**
 * Words that say nothing about what is asked: English and Spanish function
 * words, and the filler of a request ("please add the ability to...").
 */
const STOP_WORDS = new Set(
  [
    // English
    'a an and are as at be been but by can cannot could did do does doing for from had has have',
    'having he her here him his how i if in into is it its just me more most my no nor not of',
    'off on once only or other our out over own same she should so some such than that the their',
    'them then there these they this those through to too under until up very was we were what',
    'when where which while who whom why will with would you your yours after again against all',
    'am any because before being below between both down during each few further above about',
    'also get gets got still even dont doesnt cant isnt wont im ive us',
    // Request filler
    'please want wants wanted wish need needs needed like able ability allow allows let lets',
    'option way feature request requests issue issues problem problems add adding new make',
    // Spanish
    'el la los las un una unos unas y o de del al en con por para que se no si es son lo le les',
    'su sus mi mis tu tus como mas pero ya hay muy sin sobre entre cuando donde este esta estos',
    'estas ese esa eso nos favor poder puede quiero queremos necesito necesitamos',
  ]
    .join(' ')
    .split(' '),
);

/** Endings that only make a word plural or past: "exports", "exported", "exporting". */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(?:sh|ch|x|ss|z)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !/(?:ss|us|is)$/.test(word)) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * A title's words as compared: lower case, accents dropped, split on
 * anything not a letter or digit, stop words out, simple endings off.
 * "Exports keep failing!" and "export fails" share both words.
 */
export function signalTokens(text: string): string[] {
  const plain = text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[’']/g, '');
  const words: string[] = [];
  for (const raw of plain.split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 2 || STOP_WORDS.has(raw)) continue;
    const word = stem(raw);
    if (!STOP_WORDS.has(word)) words.push(word);
  }
  return words;
}

type Vector = Map<string, number>;

/**
 * Each text as a unit-length TF-IDF vector over `signalTokens`: a word
 * repeated counts less than twice (1 + ln tf), and a word every text has
 * counts least (smoothed idf, as scikit-learn computes it). A text with no
 * words left is the empty vector, alike to nothing.
 */
function tfidfVectors(texts: readonly string[]): Vector[] {
  const counted = texts.map((text) => {
    const tf = new Map<string, number>();
    for (const word of signalTokens(text)) tf.set(word, (tf.get(word) ?? 0) + 1);
    return tf;
  });
  const df = new Map<string, number>();
  for (const tf of counted) for (const word of tf.keys()) df.set(word, (df.get(word) ?? 0) + 1);
  const n = texts.length;
  return counted.map((tf) => {
    const vector: Vector = new Map();
    let norm = 0;
    for (const [word, count] of tf) {
      const weight = (1 + Math.log(count)) * (Math.log((1 + n) / (1 + df.get(word)!)) + 1);
      vector.set(word, weight);
      norm += weight * weight;
    }
    const length = Math.sqrt(norm);
    for (const [word, weight] of vector) vector.set(word, weight / length);
    return vector;
  });
}

type Postings = Map<string, { index: number; weight: number }[]>;

/** For each word, the texts that have it and its weight in each, in text order. */
function postingsOf(vectors: readonly Vector[]): Postings {
  const postings: Postings = new Map();
  vectors.forEach((vector, index) => {
    for (const [word, weight] of vector) {
      const list = postings.get(word);
      if (list) list.push({ index, weight });
      else postings.set(word, [{ index, weight }]);
    }
  });
  return postings;
}

/**
 * Text `a`'s dot product with each later text sharing a word, summed into
 * `dot`; answers which texts it reached, in index order.
 */
function dotsAfter(a: number, vector: Vector, postings: Postings, dot: Float64Array): number[] {
  const touched: number[] = [];
  for (const [word, weight] of vector) {
    for (const posting of postings.get(word)!) {
      if (posting.index <= a) continue;
      // Every weight is positive, so a zero is a text not yet reached.
      const sofar = dot[posting.index]!;
      if (sofar === 0) touched.push(posting.index);
      dot[posting.index] = sofar + weight * posting.weight;
    }
  }
  return touched.sort((x, y) => x - y);
}

/**
 * Every pair of texts whose TF-IDF cosine is at least `threshold`, lower
 * index first, in index order. Only pairs sharing a word are ever scored,
 * through an index from word to texts, so a few thousand short titles take
 * milliseconds rather than the millions of comparisons every pair would.
 */
export function lexicalPairs(texts: readonly string[], threshold: number): SimilarPair[] {
  const vectors = tfidfVectors(texts);
  const postings = postingsOf(vectors);
  const pairs: SimilarPair[] = [];
  // One scratch row, cleared after each text, rather than one per text.
  const dot = new Float64Array(texts.length);
  vectors.forEach((vector, a) => {
    for (const b of dotsAfter(a, vector, postings, dot)) {
      // Rounded, so the same pair scores the same however the sum was ordered.
      const score = Math.min(1, Math.round(dot[b]! * 1e9) / 1e9);
      if (score >= threshold) pairs.push({ a, b, score });
      dot[b] = 0;
    }
  });
  return pairs;
}

/** Neighbours of each item at or above the threshold, the higher score kept if a pair repeats. */
function neighbours(size: number, pairs: readonly SimilarPair[], threshold: number) {
  const near = Array.from({ length: size }, () => new Map<number, number>());
  for (const { a, b, score } of pairs) {
    if (a === b || a < 0 || b < 0 || a >= size || b >= size) continue;
    if (!Number.isFinite(score) || score < threshold) continue;
    near[a]!.set(b, Math.max(score, near[a]!.get(b) ?? 0));
    near[b]!.set(a, Math.max(score, near[b]!.get(a) ?? 0));
  }
  return near;
}

/** Most asked for first; ties by id, so the same input always gives the same order. */
function anchorOrder(items: readonly SignalItem[]): number[] {
  return items
    .map((_, index) => index)
    .sort((x, y) => {
      const a = items[x]!;
      const b = items[y]!;
      return b.weight - a.weight || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
}

/**
 * Items grouped by likeness, each group a list of indices, its anchor first.
 *
 * Greedy, around anchors: the most asked for item not yet in a group starts
 * one and takes every free item at least `threshold` alike to it, then the
 * next. Only likeness to the anchor counts, so A like B like C does not put
 * A with C unless C is like A too: no chaining. The order of `items` and
 * of `pairs` makes no difference to the groups.
 */
export function clusterItems(
  items: readonly SignalItem[],
  pairs: readonly SimilarPair[],
  threshold: number,
): number[][] {
  const near = neighbours(items.length, pairs, threshold);
  const order = anchorOrder(items);
  const rank = new Map(order.map((index, place) => [index, place]));
  const taken = new Set<number>();
  const groups: number[][] = [];
  for (const anchor of order) {
    if (taken.has(anchor)) continue;
    taken.add(anchor);
    const members = [...near[anchor]!.keys()]
      .filter((index) => !taken.has(index))
      .sort((x, y) => rank.get(x)! - rank.get(y)!);
    for (const index of members) taken.add(index);
    groups.push([anchor, ...members]);
  }
  return groups;
}

/**
 * The member most like the rest of its group: the highest summed likeness to
 * the others, ties to the most asked for, then the shortest title, then id.
 * Its title names the theme.
 */
export function representative(
  items: readonly SignalItem[],
  group: readonly number[],
  pairs: readonly SimilarPair[],
): number {
  const inGroup = new Set(group);
  const sum = new Map(group.map((index) => [index, 0]));
  for (const { a, b, score } of pairs) {
    if (a === b || !inGroup.has(a) || !inGroup.has(b) || !Number.isFinite(score)) continue;
    sum.set(a, sum.get(a)! + score);
    sum.set(b, sum.get(b)! + score);
  }
  return [...group].sort((x, y) => {
    const a = items[x]!;
    const b = items[y]!;
    return (
      sum.get(y)! - sum.get(x)! ||
      b.weight - a.weight ||
      a.text.length - b.text.length ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  })[0]!;
}

/** How many of these days fall in the last `TREND_DAYS`, and in the `TREND_DAYS` before. */
export function trendOf(dates: readonly Date[], now: Date) {
  const end = now.getTime();
  const split = end - TREND_DAYS * DAY_MS;
  const start = split - TREND_DAYS * DAY_MS;
  let recent = 0;
  let previous = 0;
  for (const date of dates) {
    const at = date.getTime();
    if (at > split && at <= end) recent += 1;
    else if (at > start && at <= split) previous += 1;
  }
  return { recent, previous, rising: recent > previous };
}

/** One request, as a theme counts it. */
export type SignalRequest = { issueId: string; customerId: string; createdAt: Date };

/** Two related issues as one key, whichever order they come in. */
export const relationKey = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`);

/**
 * Requests without their copies. Gathering a theme onto an issue lists
 * its customers there again and relates the two issues; counted twice,
 * those copies would double a theme and make it look newly busy. So a
 * request is left out when the same customer asked earlier for an issue
 * related to its own: the first asking counts, once. Ties in time go to
 * the lower issue id. The order of `requests` makes no difference.
 */
export function withoutCopies<T extends SignalRequest>(
  requests: readonly T[],
  related: ReadonlySet<string>,
): T[] {
  if (related.size === 0) return [...requests];
  const oldestFirst = [...requests].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() ||
      (a.issueId < b.issueId ? -1 : a.issueId > b.issueId ? 1 : 0),
  );
  const askedFor = new Map<string, string[]>();
  const kept = new Set<T>();
  for (const request of oldestFirst) {
    const earlier = askedFor.get(request.customerId);
    const copy = earlier?.some((issueId) => related.has(relationKey(issueId, request.issueId)));
    if (earlier) earlier.push(request.issueId);
    else askedFor.set(request.customerId, [request.issueId]);
    if (!copy) kept.add(request);
  }
  return requests.filter((request) => kept.has(request));
}

/** A group of items summed up as the page shows it. */
export type Theme = {
  label: string;
  /** The issues in it, the one that names it first, then most asked for. */
  issueIds: string[];
  requests: number;
  customers: number;
  newestAt: Date;
  recent: number;
  previous: number;
  rising: boolean;
};

/**
 * Groups turned into themes: each named by its representative's title, with
 * its requests, distinct customers, newest request and trend. Themes with
 * fewer than `THEME_MIN_REQUESTS` requests are left out. Most requests
 * first, then most customers, then the newest, then by name.
 */
export function buildThemes(
  items: readonly SignalItem[],
  groups: readonly (readonly number[])[],
  pairs: readonly SimilarPair[],
  requests: readonly SignalRequest[],
  now: Date,
): Theme[] {
  const byIssue = new Map<string, SignalRequest[]>();
  for (const request of requests) {
    const list = byIssue.get(request.issueId) ?? [];
    list.push(request);
    byIssue.set(request.issueId, list);
  }
  const themes: Theme[] = [];
  for (const group of groups) {
    const asked = group.flatMap((index) => byIssue.get(items[index]!.id) ?? []);
    if (asked.length < THEME_MIN_REQUESTS) continue;
    const head = representative(items, group, pairs);
    const dates = asked.map((request) => request.createdAt);
    themes.push({
      label: items[head]!.text,
      issueIds: [head, ...group.filter((index) => index !== head)].map((i) => items[i]!.id),
      requests: asked.length,
      customers: new Set(asked.map((request) => request.customerId)).size,
      newestAt: new Date(Math.max(...dates.map((date) => date.getTime()))),
      ...trendOf(dates, now),
    });
  }
  return themes.sort(
    (a, b) =>
      b.requests - a.requests ||
      b.customers - a.customers ||
      b.newestAt.getTime() - a.newestAt.getTime() ||
      (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) ||
      (a.issueIds[0]! < b.issueIds[0]! ? -1 : 1),
  );
}
