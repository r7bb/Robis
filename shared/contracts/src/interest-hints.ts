import { withoutHiddenMarks } from './hidden-marks.ts';

/**
 * Interest hints (organization mode): an entry in a member's register of
 * interests may carry a name to watch for, such as a company or a person,
 * and Robis tells that member, and nobody else, where the words of a
 * meeting (a motion, an agenda item, a paper's title) mention it. Kept
 * here so the API and the tests agree on what counts as a mention.
 *
 * A mention is the whole phrase, whatever its case, accents or spacing:
 * "Harbour Boats" is found in "HARBOUR boats Ltd" but never in "Harbour
 * Boatshed". It is a reminder, and never blocks anything.
 */

/** The shortest name to watch for, in characters. */
export const INTEREST_WATCH_FOR_MIN = 2;

/** The longest name to watch for, in characters. */
export const INTEREST_WATCH_FOR_MAX = 80;

/** An entry as hints read it: its id and its name to watch for, if any. */
export type InterestWatch = { id: string; watchFor: string | null };

/** Words to look in: what they belong to, and its id. Two with one kind and id are one thing. */
export type InterestHintText<K extends string = string> = { kind: K; id: string; text: string };

/** One entry a text mentions. */
export type InterestHintEntry = { entryId: string; watchFor: string };

/** A thing that mentions at least one name, with each entry it mentions, in the order given. */
export type InterestHint<K extends string = string> = {
  kind: K;
  id: string;
  entries: InterestHintEntry[];
};

/** A letter, a digit or an underscore: what a word is made of, in any script. */
const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

/**
 * Words folded for comparing: hidden marks dropped, compatibility forms opened up, accents
 * taken off, curly apostrophes made straight, every run of space one
 * space, and lower case.
 */
function fold(text: string): string {
  return withoutHiddenMarks(text)
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/gu, ' ')
    .toLowerCase();
}

/** The last character before `at`, or the first from it, whole even past the basic plane. */
const lastBefore = (text: string, at: number) => [...text.slice(Math.max(0, at - 2), at)].at(-1);
const firstFrom = (text: string, at: number) => [...text.slice(at, at + 2)][0];

const isWord = (character: string | undefined) =>
  character !== undefined && WORD_CHARACTER.test(character);

/**
 * Whether folded `text` holds folded `phrase` with no letter, digit or
 * underscore running on before or after it, where the phrase itself
 * begins or ends with one.
 */
function mentions(text: string, phrase: string): boolean {
  const startsWord = isWord(firstFrom(phrase, 0));
  const endsWord = isWord(lastBefore(phrase, phrase.length));
  for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) {
    const end = at + phrase.length;
    const before = startsWord && isWord(lastBefore(text, at));
    const after = endsWord && isWord(firstFrom(text, end));
    if (!before && !after) return true;
  }
  return false;
}

/** Each entry with a name to watch for, folded; a name that folds to nothing is left out. */
function watched(entries: readonly InterestWatch[]) {
  return entries.flatMap(({ id, watchFor }) => {
    const phrase = watchFor === null ? '' : fold(watchFor).trim();
    return watchFor === null || phrase === '' ? [] : [{ entryId: id, watchFor, phrase }];
  });
}

/**
 * Which entries each text mentions: one hint for each thing (kind and id)
 * with at least one, in the order the texts first name it, its entries in
 * the order given. Texts with one kind and id, such as an agenda item's
 * title and its notes, are read one by one, never run together.
 */
export function interestHints<K extends string>(
  entries: readonly InterestWatch[],
  texts: readonly InterestHintText<K>[],
): InterestHint<K>[] {
  const names = watched(entries);
  if (names.length === 0) return [];
  const found = new Map<string, { kind: K; id: string; ids: Set<string> }>();
  for (const { kind, id, text } of texts) {
    const folded = fold(text);
    const key = `${kind}:${id}`;
    const hit = names.filter((name) => mentions(folded, name.phrase)).map((name) => name.entryId);
    const before = found.get(key) ?? { kind, id, ids: new Set<string>() };
    found.set(key, { ...before, ids: new Set([...before.ids, ...hit]) });
  }
  return [...found.values()].flatMap(({ kind, id, ids }) => {
    const hits = names.filter((name) => ids.has(name.entryId));
    return hits.length === 0
      ? []
      : [{ kind, id, entries: hits.map(({ entryId, watchFor }) => ({ entryId, watchFor })) }];
  });
}
