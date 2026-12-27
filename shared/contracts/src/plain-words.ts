import type { Inline } from './inline-marks.ts';
import { type MessageBlock, messageMarks } from './message-marks.ts';
import { hiddenHost } from './safe-href.ts';

/**
 * What people write to each other may carry light formatting: **bold**,
 * *italic*, `code`, [a link](https://…), fenced code, quotes and lists.
 * Wherever those words travel as plain text (a notification, a push, a
 * mail, a quote above a reply, a search result) the marks come off, so
 * nobody reads `**` where the writer saw bold. Read by the same reader
 * that draws them (`message-marks.ts`), so the words are the ones shown:
 * a link's words, followed by the site it really goes to when they show
 * another, and an address that may not be a link as it was typed.
 */
export function plainWords(text: string): string {
  return messageMarks(text).blocks.map(blockWords).join('\n');
}

function blockWords(block: MessageBlock): string {
  switch (block.kind) {
    case 'lines':
    case 'quote':
      return block.lines.map(lineWords).join('\n');
    case 'list':
      return block.items.map(lineWords).join('\n');
    case 'code':
      return block.text;
  }
}

function lineWords(pieces: readonly Inline[]): string {
  return pieces.map(pieceWords).join('');
}

function pieceWords(piece: Inline): string {
  switch (piece.kind) {
    case 'text':
    case 'code':
      return piece.text;
    case 'strong':
    case 'em':
      return lineWords(piece.children);
    case 'url':
      return piece.url;
    case 'issue':
      return piece.key;
    case 'link': {
      const words = lineWords(piece.children);
      const realSite = piece.href === null ? null : hiddenHost(words, piece.href);
      return realSite === null ? words : `${words} (${realSite})`;
    }
  }
}

type HighlightPart = { text: string; match: boolean };

/** The most matched words marked again in one excerpt: a search's own words, never more. */
const TERMS_MAX = 32;
/** How long an excerpt runs, and how many words it keeps ahead of the first match. */
const EXCERPT_WORDS = 24;
const WORDS_BEFORE = 8;
const SPECIAL = /[.*+?^${}()|[\]\\]/g;

/**
 * A search excerpt of formatted words (a message, a comment), read plain.
 * The search's own excerpt (`headline`) says which words matched; the
 * marks come off the whole of `source` first, then those words are marked
 * again wherever they still show, and the excerpt is cut round the first
 * one. Cutting after the marks are off means an excerpt never starts or
 * ends inside a mark, and a match that sat in a link's address is simply
 * not shown, without putting the rest of the marking out of step.
 */
export function plainExcerpt(source: string, headline: readonly HighlightPart[]): HighlightPart[] {
  const text = plainWords(source).replace(/\s+/g, ' ').trim();
  const marked = highlighted(text, termsOf(headline));
  const words = [...text.matchAll(/\S+/g)];
  if (words.length <= EXCERPT_WORDS) return marked;
  const firstMatch = matchStart(marked);
  const matchWord = firstMatch === null ? 0 : wordAt(words, firstMatch);
  const first = Math.max(0, Math.min(matchWord - WORDS_BEFORE, words.length - EXCERPT_WORDS));
  const last = words[first + EXCERPT_WORDS - 1]!;
  return sliced(marked, words[first]!.index ?? 0, (last.index ?? 0) + last[0].length);
}

function termsOf(headline: readonly HighlightPart[]): string[] {
  const terms = headline.filter((part) => part.match && part.text).map((part) => part.text);
  return [...new Set(terms)].slice(0, TERMS_MAX).sort((one, two) => two.length - one.length);
}

function highlighted(text: string, terms: readonly string[]): HighlightPart[] {
  if (!text) return [];
  if (terms.length === 0) return [{ text, match: false }];
  const alternatives = terms.map((term) => term.replace(SPECIAL, '\\$&')).join('|');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, 'gu');
  const parts: HighlightPart[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), match: false });
    parts.push({ text: match[0], match: true });
    last = at + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts;
}

/** Where the first marked word starts, or null when none shows. */
function matchStart(parts: readonly HighlightPart[]): number | null {
  let at = 0;
  for (const part of parts) {
    if (part.match) return at;
    at += part.text.length;
  }
  return null;
}

/** The index of the word holding character `at`. */
function wordAt(words: readonly RegExpMatchArray[], at: number): number {
  const index = words.findIndex((word) => (word.index ?? 0) + word[0].length > at);
  return index === -1 ? words.length - 1 : index;
}

/** The parts between characters `from` and `to`. */
function sliced(parts: readonly HighlightPart[], from: number, to: number): HighlightPart[] {
  const kept: HighlightPart[] = [];
  let at = 0;
  for (const part of parts) {
    const start = Math.max(from, at);
    const end = Math.min(to, at + part.text.length);
    if (end > start) kept.push({ text: part.text.slice(start - at, end - at), match: part.match });
    at += part.text.length;
  }
  return kept;
}
