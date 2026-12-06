/**
 * Names for files people attach, fit to show and to download under, and
 * the header that downloads a file by its name. Shared by every kind of
 * named attachment (PDFs, text files).
 */

/** The longest name kept, in characters, extension included. */
const MAX_NAME_LENGTH = 120;

/** Without half a character: a surrogate with no partner, which no header can carry. */
const wellFormed = (value: string) =>
  value.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

/**
 * A clean name: the last part of a path, with no control characters or
 * quotes, at most `MAX_NAME_LENGTH` characters (cut between characters,
 * never inside one), ending in one of `extensions`, or the first of them
 * when it ends in none. Nothing usable left gives `document.<first>`.
 */
export function cleanName(raw: string | undefined, extensions: readonly string[]): string {
  const base =
    wellFormed(raw ?? '')
      .split(/[\\/]/)
      .pop() ?? '';
  const cleaned = base
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this removes
    .replace(/[\u0000-\u001f\u007f"<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const found = /\.([a-z0-9]{1,8})$/i.exec(cleaned)?.[1]?.toLowerCase();
  const extension = found && extensions.includes(found) ? found : extensions[0]!;
  const stem = (
    found && extensions.includes(found) ? cleaned.slice(0, -found.length - 1) : cleaned
  ).trim();
  if (!stem) return `document.${extension}`;
  return `${Array.from(stem)
    .slice(0, MAX_NAME_LENGTH - extension.length - 1)
    .join('')
    .trim()}.${extension}`;
}

/** Percent-encoded as RFC 5987 asks: `encodeURIComponent` leaves `'()*!` as they are. */
const rfc5987 = (value: string) =>
  encodeURIComponent(value).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/**
 * A `Content-Disposition` that downloads the file under its name: a plain
 * ASCII fallback, and the full name in UTF-8 for browsers that read it.
 */
export function downloadDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\w .()-]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${rfc5987(fileName)}`;
}
