/**
 * Which addresses written in a document may become a working link: web
 * pages, mail, and places inside Robis. Anything else (`javascript:`,
 * `data:`, `vbscript:`, a file) stays words. The address is read the way a
 * browser would read it, after dropping the spaces and control characters
 * a browser ignores, so `java\tscript:` is caught too. No React here.
 */

const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'mailto:']);
/** Characters a browser drops from an address before reading its scheme. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are exactly the characters to strip
const IGNORED = /[\u0000-\u0020\u007f-\u009f\u200b-\u200d\u2060\ufeff]/g;
/** Any parseable base: only used to resolve a path inside Robis. */
const BASE = 'https://robis.invalid';

/** `url` as a link may point to it, or null when it must stay plain text. */
export function safeHref(url: string): string | null {
  const cleaned = url.replace(IGNORED, '');
  if (cleaned.length === 0) return null;
  // A path inside Robis: one slash, never two (`//host` is another site).
  if (cleaned.startsWith('/') && !cleaned.startsWith('//') && !cleaned.startsWith('/\\')) {
    try {
      return new URL(cleaned, BASE).origin === BASE ? cleaned : null;
    } catch {
      return null;
    }
  }
  if (cleaned.startsWith('#')) return cleaned;
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }
  return ALLOWED_SCHEMES.has(parsed.protocol) ? cleaned : null;
}

/** Whether a safe address leaves Robis, so it opens in a new tab. */
export function isExternal(href: string): boolean {
  return /^https?:/i.test(href);
}

/** How much of a link's words is looked at, and how many words of it: more than any label needs. */
const LABEL_SCAN_MAX = 2_000;
const WORDS_MAX = 64;
/** Brackets, quotes and sentence marks that sit round an address in words, not in it. */
const OPENERS = new Set(['(', '[', '{', '<', '"', "'", '‘', '“']);
const CLOSERS = new Set([')', ']', '}', '>', '"', "'", '’', '”', '.', ',', ';', ':', '!', '?']);
const SCHEME = /^https?:\/\//i;
const DOMAIN_PART = /^[\p{L}\p{N}-]+$/u;
const TOP_LEVEL = /^\p{L}{2,}$/u;

/**
 * The site a link really goes to, when its words show a different one:
 * any web address or bare domain in the words counts, wherever it sits
 * (`Sign in at https://bank.example`, `bank.example login`), read as a
 * browser would (no trailing dot, port or `user@` in front, any case,
 * `www.` or not, a lookalike letter from another alphabet as itself). So
 * `[https://bank.example](https://evil.example)` gives `evil.example`, and
 * the page names it beside the words. For a mail link, the real address
 * when the words show another address or a web address. Null when the
 * words show no address, or only the real one.
 */
export function hiddenHost(label: string, href: string): string | null {
  if (/^mailto:/i.test(href)) return hiddenMailbox(label, href);
  if (!isExternal(href)) return null;
  const real = hostOf(href);
  if (real === null) return null;
  const site = siteOf(real);
  const shown = wordsOf(label).flatMap(shownHosts);
  return shown.some((host) => siteOf(host) !== site) ? real : null;
}

/** The words of a label worth reading, each without the punctuation round it. */
function wordsOf(label: string): string[] {
  return label
    .slice(0, LABEL_SCAN_MAX)
    .split(/\s+/)
    .slice(0, WORDS_MAX)
    .map(trimEdges)
    .filter((word) => word.length > 0);
}

function trimEdges(word: string): string {
  let from = 0;
  let to = word.length;
  while (from < to && OPENERS.has(word[from]!)) from += 1;
  while (to > from && CLOSERS.has(word[to - 1]!)) to -= 1;
  return word.slice(from, to);
}

/**
 * The hosts a word shows a reader: its host, and the part before an `@`
 * when that reads as a site too (`bank.example@evil.example`). A word with
 * a scheme shows its host whatever it is; one without, only a domain.
 */
function shownHosts(word: string): string[] {
  const scheme = SCHEME.exec(word);
  const rest = scheme ? word.slice(scheme[0].length) : word;
  const end = rest.search(/[/?#]/);
  const authority = end === -1 ? rest : rest.slice(0, end);
  const at = authority.lastIndexOf('@');
  const host = withoutPort(authority.slice(at + 1));
  const before = at === -1 ? null : withoutPort(authority.slice(0, at));
  const hosts: string[] = [];
  if (host && (scheme || isDomain(host))) hosts.push(host);
  if (before && isDomain(before)) hosts.push(before);
  return hosts.flatMap((shown) => {
    const read = hostOf(`https://${shown}`);
    return read === null ? [] : [read];
  });
}

/** A host without its `:port` and trailing dots. */
function withoutPort(authority: string): string {
  const colon = authority.indexOf(':');
  let host = colon === -1 ? authority : authority.slice(0, colon);
  while (host.endsWith('.')) host = host.slice(0, -1);
  return host;
}

/** Two or more parts of letters, digits and hyphens, the last all letters: `bank.example`, `bаnk.com`. */
function isDomain(host: string): boolean {
  const parts = host.split('.');
  return (
    parts.length >= 2 &&
    parts.every((part) => DOMAIN_PART.test(part)) &&
    TOP_LEVEL.test(parts.at(-1)!)
  );
}

/** The address a mail link writes to, when its words show another address or a web address. */
function hiddenMailbox(label: string, href: string): string | null {
  const real = mailboxOf(href);
  if (real === null) return null;
  for (const word of wordsOf(label)) {
    const mailbox = word.replace(/^mailto:/i, '');
    if (mailbox.includes('@')) {
      if (mailbox.toLowerCase() !== real.toLowerCase()) return real;
    } else if (shownHosts(word).length > 0) {
      return real;
    }
  }
  return null;
}

function mailboxOf(href: string): string | null {
  const address = href.slice('mailto:'.length).split('?')[0]!;
  try {
    const decoded = decodeURIComponent(address).trim();
    return decoded.includes('@') ? decoded : null;
  } catch {
    return null;
  }
}

function hostOf(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith('.') ? host.slice(0, -1) : host;
  } catch {
    return null;
  }
}

/** A host as the same site: `www.` or not. */
const siteOf = (host: string) => host.replace(/^www\./, '');
