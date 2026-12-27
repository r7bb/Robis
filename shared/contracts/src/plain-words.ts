/**
 * What people write to each other may carry light formatting: **bold**,
 * *italic*, `code`, [a link](https://…), fenced code and `> ` quotes.
 * Wherever those words travel as plain text (a notification, a push, a
 * mail, a quote above a reply, a search result) the marks come off, so
 * nobody reads `**` where the writer saw bold. Read the way the app draws
 * them, in one pass over each line: a line of ten thousand `[` or `*a `
 * costs no more than its length.
 */

/** Three backticks on a line of their own, a language name after them allowed. */
const FENCE = /^\s*```[\w+#.-]*\s*$/;
const QUOTE = /^>(?: |$)/;
/** The address part of a link, read where the label's `](` leaves off. */
const LINK_URL = /[^()\s]+\)/y;
/** A bare web address: its insides are never marks. */
const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>"'`]+/y;
/** What may not come just before an address for it to be one. */
const BEFORE_ADDRESS = /[\w@/.-]/;
const WORD = /[\p{L}\p{N}]/u;
const SPACE = /\s/;
/** Characters at an address's end that belong to the sentence around it. */
const TRAILING = new Set(['*', '_', '.', ',', ';', ':', '!', '?', "'", '"']);

/** The words of `text` as they read with their formatting marks taken off. */
export function plainWords(text: string): string {
  const lines = text.split('\n');
  const fences = lines.flatMap((line, index) => (FENCE.test(line) ? [index] : []));
  // A fence left open is words, as it is drawn.
  if (fences.length % 2 === 1) fences.pop();
  const fenceLines = new Set(fences);
  const words: string[] = [];
  let inCode = false;
  for (const [index, line] of lines.entries()) {
    if (fenceLines.has(index)) {
      inCode = !inCode;
      continue;
    }
    words.push(inCode ? line : lineWords(line.replace(QUOTE, '')));
  }
  return words.join('\n');
}

/**
 * `find` with its last answer for each needle kept: asked again from a
 * place between the last start and the last answer, the answer is the same.
 */
function remembered(
  find: (needle: string, from: number) => number,
): (needle: string, from: number) => number {
  const last = new Map<string, { from: number; at: number }>();
  return (needle, from) => {
    const kept = last.get(needle);
    if (kept && kept.from <= from && (kept.at === -1 || kept.at >= from)) return kept.at;
    const at = find(needle, from);
    last.set(needle, { from, at });
    return at;
  };
}

type Line = {
  text: string;
  next: (needle: string, from: number) => number;
  closer: (mark: string, from: number) => number;
  linkEnd: (labelTo: number) => number;
  /** Closing marks already paired with an opening one, to leave out. */
  dropped: Set<number>;
  /** A link's `](address)`, from its `]` to just past its `)`, to leave out. */
  tails: Map<number, number>;
};

function lineWords(text: string): string {
  const linkEnds = new Map<number, number>();
  const line: Line = {
    text,
    next: remembered((needle, from) => text.indexOf(needle, from)),
    closer: remembered((mark, from) => closingMark(text, from, mark)),
    linkEnd: (labelTo) => {
      const known = linkEnds.get(labelTo);
      if (known !== undefined) return known;
      LINK_URL.lastIndex = labelTo + 2;
      const found = LINK_URL.exec(text) ? LINK_URL.lastIndex : -1;
      linkEnds.set(labelTo, found);
      return found;
    },
    dropped: new Set(),
    tails: new Map(),
  };
  let words = '';
  let at = 0;
  while (at < text.length) {
    const tail = line.tails.get(at);
    if (tail !== undefined) {
      at = tail;
      continue;
    }
    if (line.dropped.has(at)) {
      at += 1;
      continue;
    }
    const [kept, next] = step(line, at);
    words += kept;
    at = next;
  }
  return words;
}

/** What the reading keeps at `at`, and where it goes on from. */
function step(line: Line, at: number): [string, number] {
  const char = line.text[at]!;
  const marked =
    char === '`'
      ? codeAt(line, at)
      : char === '['
        ? linkAt(line, at)
        : char === '*' || char === '_'
          ? emphasisAt(line, at)
          : addressAt(line, at);
  return marked ?? [char, at + 1];
}

/** A run of code keeps its words as typed, backticks off. */
function codeAt(line: Line, at: number): [string, number] | null {
  const close = line.next('`', at + 1);
  return close > at + 1 ? [line.text.slice(at + 1, close), close + 1] : null;
}

/** A link keeps its words: the `[` goes now, its `](address)` when the reading gets there. */
function linkAt(line: Line, at: number): [string, number] | null {
  const labelTo = line.next(']', at + 1);
  if (labelTo <= at + 1 || line.text[labelTo + 1] !== '(') return null;
  const linkEnd = line.linkEnd(labelTo);
  if (linkEnd === -1) return null;
  line.tails.set(labelTo, linkEnd);
  return ['', at + 1];
}

function emphasisAt(line: Line, at: number): [string, number] | null {
  const open = emphasisOpen(line, at);
  return open === -1 ? null : ['', open];
}

/** A bare web address is kept whole: its insides are never marks. */
function addressAt(line: Line, at: number): [string, number] | null {
  const { text } = line;
  const char = text[at];
  if ((char !== 'h' && char !== 'w') || BEFORE_ADDRESS.test(text[at - 1] ?? ' ')) return null;
  const address = bareAddress(text, at);
  return address ? [address, at + address.length] : null;
}

/**
 * Where the words start after an opening `**`, `__`, `*` or `_` at `at`,
 * its closing mark set aside to leave out; -1 when it opens nothing.
 */
function emphasisOpen(line: Line, at: number): number {
  const { text } = line;
  const char = text[at]!;
  if (char === '_' && at > 0 && WORD.test(text[at - 1]!)) return -1;
  const marks = text[at + 1] === char ? 2 : 1;
  const open = at + marks;
  if (open >= text.length || SPACE.test(text[open]!) || text[open] === char) return -1;
  const close = line.closer(char.repeat(marks), open + 1);
  if (close === -1) return -1;
  const after = close + marks;
  if (char === '_' && after < text.length && WORD.test(text[after]!)) return -1;
  for (let index = close; index < after; index += 1) line.dropped.add(index);
  return open;
}

/**
 * The first place at or after `from` where `mark` may close a run: not
 * after a space, and a single `*` that is half of a `**` belongs to a bold
 * run inside, not to this one.
 */
function closingMark(text: string, from: number, mark: string): number {
  const single = mark.length === 1;
  for (let at = text.indexOf(mark, from); at !== -1; ) {
    const halfOfDouble = single && (text[at + 1] === mark || text[at - 1] === mark);
    if (!SPACE.test(text[at - 1] ?? ' ') && !halfOfDouble) return at;
    at = text.indexOf(mark, at + (halfOfDouble ? 2 : 1));
  }
  return -1;
}

/** The web address starting at `at`, without the sentence's punctuation after it. */
function bareAddress(text: string, at: number): string | null {
  ADDRESS.lastIndex = at;
  const match = ADDRESS.exec(text);
  if (!match) return null;
  let end = match[0].length;
  while (end > 0 && TRAILING.has(match[0][end - 1]!)) end -= 1;
  return end > 0 ? match[0].slice(0, end) : null;
}
