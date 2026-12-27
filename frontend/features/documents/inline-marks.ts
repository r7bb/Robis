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

/** A bare web address found by the caller: where it sits in the line and where it goes. */
type AddressSpan = { start: number; end: number; href: string };

export type InlineOptions = {
  /**
   * Finds the bare web addresses in a line in place of the reading here
   * (http and https only), for text that links them its own way: chat
   * links `www.` too, and keeps a closing bracket an address opened.
   */
  addresses?: (text: string) => readonly AddressSpan[];
};

/** The address part of a link, read where the label's `](` leaves off. */
const LINK_URL = /[^()\s]+\)/y;
const BARE_URL = /https?:\/\/[^\s<>()[\]]+/y;
/** Punctuation that ends a sentence rather than an address. */
const TRAILING = /[.,;:!?'"’]+$/;
const WORD = /[\p{L}\p{N}]/u;
/**
 * How deep bold, italic and links may sit inside each other. Past this the
 * marks stay as typed, so a line of `*_*_*_…` cannot run the stack out.
 */
const NESTING_MAX = 8;

/**
 * One line being read. Every search for a closing mark is remembered, and
 * the reading only moves forward, so each search picks up where the last
 * one stopped: a line of ten thousand `[` or `*a ` is read in one pass
 * instead of one pass per mark.
 */
type Scan = {
  text: string;
  base: number;
  keys: ReadonlyMap<number, KeyMatch>;
  /** The caller's addresses by where they start, or null to read http and https here. */
  addresses: ReadonlyMap<number, AddressSpan> | null;
  /** Where the address of a link whose label ends at `labelTo` ends, or -1. */
  linkEnd: (labelTo: number) => number;
  /** The next `needle` at or after `from`, or -1. */
  next: (needle: string, from: number) => number;
  /** The next place `mark` may close a run, at or after `from`, or -1. */
  closer: (mark: string, from: number) => number;
};

/** The marks in `text`, as pieces that cover it end to end, at offsets counted from `base`. */
export function parseInline(
  text: string,
  prefixes: ReadonlySet<string> = new Set(),
  base = 0,
  { addresses }: InlineOptions = {},
): Inline[] {
  const keys = new Map(findIssueKeys(text, prefixes).map((key) => [key.start, key]));
  const linkEnds = new Map<number, number>();
  const scan: Scan = {
    text,
    base,
    keys,
    addresses: addresses ? new Map(addresses(text).map((span) => [span.start, span])) : null,
    // Many `[` can share one `](address)`: it is read once, not once for each.
    linkEnd: (labelTo) => {
      const known = linkEnds.get(labelTo);
      if (known !== undefined) return known;
      LINK_URL.lastIndex = labelTo + 2;
      const found = LINK_URL.exec(text) ? LINK_URL.lastIndex : -1;
      linkEnds.set(labelTo, found);
      return found;
    },
    next: remembered((needle, from) => text.indexOf(needle, from)),
    closer: remembered((mark, from) => closingMark(text, from, mark)),
  };
  return piecesOf(scan, 0, text.length, 0, true);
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

/** The pieces of the line from `start` to `end`. Inside a link's label, keys are words. */
function piecesOf(scan: Scan, start: number, end: number, depth: number, keys: boolean): Inline[] {
  const pieces: Inline[] = [];
  let plainFrom = start;
  let at = start;
  while (at < end) {
    const found = markAt(scan, at, end, depth, keys);
    if (!found) {
      at += 1;
      continue;
    }
    if (at > plainFrom) pieces.push(plain(scan, plainFrom, at));
    pieces.push(found);
    at = found.to - scan.base;
    plainFrom = at;
  }
  if (end > plainFrom) pieces.push(plain(scan, plainFrom, end));
  return pieces;
}

function plain({ text, base }: Scan, from: number, to: number): Inline {
  return { kind: 'text', from: from + base, to: to + base, text: text.slice(from, to) };
}

/** The mark that starts at `at`, if one does and ends by `end`. */
function markAt(scan: Scan, at: number, end: number, depth: number, keys: boolean): Found | null {
  const char = scan.text[at]!;
  if (char === '`') return codeAt(scan, at, end);
  if (char === '[') return depth < NESTING_MAX ? linkAt(scan, at, end, depth) : null;
  if (char === '*' || char === '_') {
    return depth < NESTING_MAX ? emphasisAt(scan, at, end, depth, keys) : null;
  }
  const url = scan.addresses
    ? addressAt(scan, at, end)
    : char === 'h'
      ? urlAt(scan, at, end)
      : null;
  if (url) return url;
  const key = keys ? scan.keys.get(at) : undefined;
  return key && key.end <= end
    ? { kind: 'issue', from: at + scan.base, to: key.end + scan.base, key: key.key }
    : null;
}

function codeAt(scan: Scan, at: number, end: number): Found | null {
  const close = scan.next('`', at + 1);
  if (close === -1 || close >= end || close === at + 1) return null;
  const { text, base } = scan;
  return { kind: 'code', from: at + base, to: close + 1 + base, text: text.slice(at + 1, close) };
}

/** `[label](address)`: the label is everything up to the first `]`, and is never empty. */
function linkAt(scan: Scan, at: number, end: number, depth: number): Found | null {
  const { text, base } = scan;
  const labelTo = scan.next(']', at + 1);
  if (labelTo === -1 || labelTo === at + 1 || text[labelTo + 1] !== '(') return null;
  const linkEnd = scan.linkEnd(labelTo);
  if (linkEnd === -1 || linkEnd > end) return null;
  const url = text.slice(labelTo + 2, linkEnd - 1);
  const labelFrom = at + 1;
  return {
    kind: 'link',
    from: at + base,
    to: linkEnd + base,
    labelFrom: labelFrom + base,
    labelTo: labelTo + base,
    url,
    href: safeHref(url),
    // A key inside a label is part of the link's words, not a link of its own.
    children: piecesOf(scan, labelFrom, labelTo, depth + 1, false).filter(isNotLink),
  };
}

const isNotLink = (piece: Inline) => piece.kind !== 'link';

/** An address the caller found starting here, when it ends by `end`. */
function addressAt(scan: Scan, at: number, end: number): Found | null {
  const span = scan.addresses?.get(at);
  if (!span || span.end > end) return null;
  const { text, base } = scan;
  return {
    kind: 'url',
    from: at + base,
    to: span.end + base,
    url: text.slice(at, span.end),
    href: span.href,
  };
}

function urlAt(scan: Scan, at: number, end: number): Found | null {
  const { text, base } = scan;
  if (at > 0 && WORD.test(text[at - 1]!)) return null;
  BARE_URL.lastIndex = at;
  const match = BARE_URL.exec(text);
  if (!match) return null;
  const url = match[0].slice(0, end - at).replace(TRAILING, '');
  if (url.length < 'http://x'.length) return null;
  return { kind: 'url', from: at + base, to: at + url.length + base, url, href: safeHref(url) };
}

/**
 * `**bold**`, `__bold__`, `*italic*` or `_italic_`: the words inside may
 * not start or end with a space, and an underscore inside a word
 * (`snake_case`) is a letter, not a mark.
 */
function emphasisAt(
  scan: Scan,
  at: number,
  end: number,
  depth: number,
  keys: boolean,
): Found | null {
  const { text, base } = scan;
  const char = text[at]!;
  if (char === '_' && at > 0 && WORD.test(text[at - 1]!)) return null;
  const double = text[at + 1] === char;
  const marks = double ? 2 : 1;
  const mark = char.repeat(marks);
  const open = at + marks;
  if (open >= end || /\s/.test(text[open]!) || text[open] === char) return null;
  const close = scan.closer(mark, open + 1);
  if (close === -1 || close + marks > end) return null;
  const after = close + marks;
  if (char === '_' && after < text.length && WORD.test(text[after]!)) return null;
  return {
    kind: double ? 'strong' : 'em',
    from: at + base,
    to: after + base,
    marks,
    children: piecesOf(scan, open, close, depth + 1, keys),
  };
}

/**
 * The first place at or after `from` where `mark` may close a run: not
 * after a space, and a single `*` that is half of a `**` belongs to a bold
 * run inside, not to this one. Whether a place may close a run does not
 * depend on where the run opened, which is what lets the scan remember it.
 */
function closingMark(text: string, from: number, mark: string): number {
  const single = mark.length === 1;
  for (let at = text.indexOf(mark, from); at !== -1; ) {
    const halfOfDouble = single && (text[at + 1] === mark || text[at - 1] === mark);
    if (!/\s/.test(text[at - 1]!) && !halfOfDouble) return at;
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
