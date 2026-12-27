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
    return new URL(cleaned, BASE).origin === BASE ? cleaned : null;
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
