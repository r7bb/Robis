/**
 * Web addresses in what people write (chat, the feed, comments, issue
 * descriptions), so each can be a link that opens in a new tab. Text is
 * split, never parsed as markup: a part is either plain text or a link,
 * and a link is only ever http or https, so nothing written can become a
 * script address. "www." without a scheme is read as https.
 */

export type LinkPart = { text: string } | { text: string; href: string };

/** A scheme or www., then anything up to a space or a character no address carries. */
const ADDRESS = /(?<![\w@/.-])(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;

/** Characters that end a sentence more often than they end an address. */
const TRAILING = new Set(['.', ',', ';', ':', '!', '?', "'", '"', '*', '_']);

/** Closing brackets kept only when the address opened them, as Wikipedia's do. */
const PAIRS: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

/**
 * The address without what belongs to the sentence around it, in one pass
 * from the end: bracket counts are taken once and kept as characters go, so
 * an address ending in a long run of brackets costs no more than its length.
 */
function trimAddress(raw: string): string {
  const open: Record<string, number> = { '(': 0, '[': 0, '{': 0 };
  const close: Record<string, number> = { ')': 0, ']': 0, '}': 0 };
  for (const char of raw) {
    if (char in open) open[char]! += 1;
    else if (char in close) close[char]! += 1;
  }
  let end = raw.length;
  while (end > 0) {
    const last = raw[end - 1]!;
    const opener = PAIRS[last];
    const unmatched = opener !== undefined && open[opener]! < close[last]!;
    if (!TRAILING.has(last) && !unmatched) break;
    if (last in open) open[last]! -= 1;
    else if (last in close) close[last]! -= 1;
    end -= 1;
  }
  return raw.slice(0, end);
}

/** The address as a link, or null when it is not a real web address. */
function hrefOf(address: string): string | null {
  const withScheme = /^www\./i.test(address) ? `https://${address}` : address;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // "https://bank.example@other.example" reads as one place and opens another.
    if (url.username || url.password) return null;
    // A host needs a dot ("https://x" is a typo, not a place), unless it is localhost.
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Where a web address sits in a text, and the link it makes. */
export type WebLinkSpan = { start: number; end: number; href: string };

/** Every web address in `text` worth a link, in order. */
export function findWebLinks(text: string): WebLinkSpan[] {
  const spans: WebLinkSpan[] = [];
  for (const match of text.matchAll(ADDRESS)) {
    const address = trimAddress(match[0]);
    const href = hrefOf(address);
    // "https://" alone, or a host with no dot: a word, not a link.
    if (!href || address.length <= 'https://'.length) continue;
    const start = match.index!;
    spans.push({ start, end: start + address.length, href });
  }
  return spans;
}

export function splitWebLinks(text: string): LinkPart[] {
  const parts: LinkPart[] = [];
  let last = 0;
  for (const { start, end, href } of findWebLinks(text)) {
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: text.slice(start, end), href });
    last = end;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts.length > 0 ? parts : [{ text }];
}

/** True when the text holds at least one web address worth a link. */
export function hasWebLink(text: string): boolean {
  return splitWebLinks(text).some((part) => 'href' in part);
}
