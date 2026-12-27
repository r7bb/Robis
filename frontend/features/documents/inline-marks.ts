import { findIssueKeys, type KeyMatch } from '../../lib/issue-keys.ts';
import { safeHref } from './safe-href.ts';

/**
 * The marks inside a line of a document: **bold**, *italic*, `code`,
 * [links](https://…), bare web addresses and issue keys (RB-142). Each
 * piece says where it sits in the line, so the editor can style the words
 * and tuck the marks away, and the read-only views can draw the same
 * thing. Text is only ever split into pieces, never treated as markup: a
 * `<script>` is words, and a link whose address is not safe has no href.
 * No React here.
 */

export type Inline =
  | { kind: 'text'; from: number; to: number; text: string }
  /** `marks` is how many characters each side are the `**` or `*`. */
  | { kind: 'strong' | 'em'; from: number; to: number; marks: number; children: Inline[] }
  | { kind: 'code'; from: number; to: number; text: string }
  /** The label is `labelFrom` to `labelTo`; `href` is null when the address may not be a link. */
  | {
      kind: 'link';
      from: number;
      to: number;
      labelFrom: number;
      labelTo: number;
      url: string;
      href: string | null;
      children: Inline[];
    }
  | { kind: 'url'; from: number; to: number; url: string; href: string | null }
  | { kind: 'issue'; from: number; to: number; key: string };

type Found = Exclude<Inline, { kind: 'text' }>;

const LINK = /^\[([^\]\n]+)\]\(([^()\s]+)\)/;
const BARE_URL = /^https?:\/\/[^\s<>()[\]]+/;
/** Punctuation that ends a sentence rather than an address. */
const TRAILING = /[.,;:!?'"’]+$/;
const WORD = /[\p{L}\p{N}]/u;

/** The marks in `text`, as pieces that cover it end to end, at offsets counted from `base`. */
export function parseInline(
  text: string,
  prefixes: ReadonlySet<string> = new Set(),
  base = 0,
): Inline[] {
  return piecesOf(text, 0, text.length, findIssueKeys(text, prefixes), base);
}

/** The pieces of `text` from `start` to `end`, keys already found across the whole line. */
function piecesOf(
  text: string,
  start: number,
  end: number,
  keys: readonly KeyMatch[],
  base: number,
): Inline[] {
  const pieces: Inline[] = [];
  let plainFrom = start;
  let at = start;
  while (at < end) {
    const found = markAt(text, at, end, keys, base);
    if (!found) {
      at += 1;
      continue;
    }
    if (at > plainFrom) pieces.push(plain(text, plainFrom, at, base));
    pieces.push(found);
    at = found.to - base;
    plainFrom = at;
  }
  if (end > plainFrom) pieces.push(plain(text, plainFrom, end, base));
  return pieces;
}

function plain(text: string, from: number, to: number, base: number): Inline {
  return { kind: 'text', from: from + base, to: to + base, text: text.slice(from, to) };
}

/** The mark that starts at `at`, if one does and ends by `end`. */
function markAt(
  text: string,
  at: number,
  end: number,
  keys: readonly KeyMatch[],
  base: number,
): Found | null {
  const char = text[at]!;
  if (char === '`') return codeAt(text, at, end, base);
  if (char === '[') return linkAt(text, at, end, base);
  if (char === '*' || char === '_') return emphasisAt(text, at, end, keys, base);
  if (char === 'h' || char === 'H') {
    const url = urlAt(text, at, end, base);
    if (url) return url;
  }
  const key = keys.find((match) => match.start === at && match.end <= end);
  return key ? { kind: 'issue', from: at + base, to: key.end + base, key: key.key } : null;
}

function codeAt(text: string, at: number, end: number, base: number): Found | null {
  const close = text.indexOf('`', at + 1);
  if (close === -1 || close >= end || close === at + 1) return null;
  return { kind: 'code', from: at + base, to: close + 1 + base, text: text.slice(at + 1, close) };
}

function linkAt(text: string, at: number, end: number, base: number): Found | null {
  const match = LINK.exec(text.slice(at, end));
  if (!match) return null;
  const label = match[1]!;
  const url = match[2]!;
  const labelFrom = at + 1;
  const labelTo = labelFrom + label.length;
  return {
    kind: 'link',
    from: at + base,
    to: at + match[0].length + base,
    labelFrom: labelFrom + base,
    labelTo: labelTo + base,
    url,
    href: safeHref(url),
    // A key inside a label is part of the link's words, not a link of its own.
    children: piecesOf(text, labelFrom, labelTo, [], base).filter(isNotLink),
  };
}

const isNotLink = (piece: Inline) => piece.kind !== 'link';

function urlAt(text: string, at: number, end: number, base: number): Found | null {
  if (at > 0 && WORD.test(text[at - 1]!)) return null;
  const match = BARE_URL.exec(text.slice(at, end));
  if (!match) return null;
  const url = match[0].replace(TRAILING, '');
  if (url.length < 'http://x'.length) return null;
  return { kind: 'url', from: at + base, to: at + url.length + base, url, href: safeHref(url) };
}

/**
 * `**bold**`, `__bold__`, `*italic*` or `_italic_`: the words inside may
 * not start or end with a space, and an underscore inside a word
 * (`snake_case`) is a letter, not a mark.
 */
function emphasisAt(
  text: string,
  at: number,
  end: number,
  keys: readonly KeyMatch[],
  base: number,
): Found | null {
  const char = text[at]!;
  if (char === '_' && at > 0 && WORD.test(text[at - 1]!)) return null;
  const double = text[at + 1] === char;
  const marks = double ? 2 : 1;
  const mark = char.repeat(marks);
  const open = at + marks;
  if (open >= end || /\s/.test(text[open]!) || text[open] === char) return null;
  const close = closingMark(text, open, end, mark);
  if (close === -1) return null;
  const after = close + marks;
  if (char === '_' && after < text.length && WORD.test(text[after]!)) return null;
  return {
    kind: double ? 'strong' : 'em',
    from: at + base,
    to: after + base,
    marks,
    children: piecesOf(text, open, close, keys, base),
  };
}

/** Where the mark that closes one opened before `from` starts, or -1. */
function closingMark(text: string, from: number, end: number, mark: string): number {
  for (let at = text.indexOf(mark, from + 1); at !== -1 && at < end; ) {
    const single = mark.length === 1;
    // A single `*` that is half of a `**` belongs to a bold run inside, not to this one.
    const halfOfDouble = single && (text[at + 1] === mark || text[at - 1] === mark);
    if (!/\s/.test(text[at - 1]!) && !halfOfDouble && at + mark.length <= end) return at;
    at = text.indexOf(mark, at + (halfOfDouble ? 2 : 1));
  }
  return -1;
}

/** The words of pieces, as they read with their marks gone. */
export function plainText(pieces: readonly Inline[]): string {
  return pieces.map(wordsOf).join('');
}

function wordsOf(piece: Inline): string {
  switch (piece.kind) {
    case 'text':
    case 'code':
      return piece.text;
    case 'strong':
    case 'em':
    case 'link':
      return plainText(piece.children);
    case 'url':
      return piece.url;
    case 'issue':
      return piece.key;
  }
}
