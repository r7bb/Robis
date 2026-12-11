/**
 * A typed word that is one slip away from a word in the text: a letter
 * wrong, missing, extra, or two swapped, as "calender" for "calendar". Only
 * for words of five letters or more; four letters are too few to guess
 * at, so "fees" never finds "feed". The palette weighs this below any true
 * match, so it only helps when nothing is spelt right.
 */

/** Below this many letters, a word must be typed right. */
const MIN_LENGTH = 5;

/** Whether `a` becomes `b` with at most one change, a swap of neighbours counting as one. */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  if (a.length === b.length) {
    const rest = (from: number) => a.slice(from) === b.slice(from);
    // One letter wrong, or two neighbours swapped.
    return (
      rest(start + 1) || (a[start] === b[start + 1] && a[start + 1] === b[start] && rest(start + 2))
    );
  }
  // One letter more in the longer: skip it there.
  const [longer, shorter] = a.length > b.length ? [a, b] : [b, a];
  return longer.slice(start + 1) === shorter.slice(start);
}

/** Whether `word` is one slip from a word in `text`, or from the start of one (still typing). */
export function nearWord(text: string, word: string): boolean {
  if (word.length < MIN_LENGTH) return false;
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .some(
      (token) =>
        token.length >= MIN_LENGTH &&
        [word.length - 1, word.length, word.length + 1].some((size) =>
          withinOneEdit(token.slice(0, size), word),
        ),
    );
}
