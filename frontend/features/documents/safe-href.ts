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

/** Words that read as a web address: with a scheme, starting www., or a bare domain. */
const LOOKS_LIKE_ADDRESS = /^(https?:\/\/|www\.|[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/|$))/i;

/**
 * The site a link really goes to, when its words show a different one:
 * `[https://bank.example](https://evil.example)` gives `evil.example`, so
 * the page can name it beside the words. Null when the words are not an
 * address, or show the same site.
 */
export function hiddenHost(label: string, href: string): string | null {
  const words = label.trim();
  if (!isExternal(href) || /\s/.test(words) || !LOOKS_LIKE_ADDRESS.test(words)) return null;
  const shown = hostOf(/^https?:\/\//i.test(words) ? words : `https://${words}`);
  const real = hostOf(href);
  if (shown === null || real === null) return null;
  return sameSite(shown, real) ? null : real;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

const sameSite = (one: string, two: string) =>
  one.replace(/^www\./, '') === two.replace(/^www\./, '');
