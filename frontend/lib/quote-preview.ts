import { plainWords } from '@robis/shared';

/** How much of the words a confirmation quotes. */
const QUOTED = 60;

/**
 * The opening of a comment or a message, on one line and in curly quotes,
 * for a dialog that asks before deleting it (it has no title to name it by).
 */
export function quotePreview(body: string): string {
  const flat = plainWords(body).replace(/\s+/g, ' ').trim();
  return flat.length > QUOTED ? `“${flat.slice(0, QUOTED)}…”` : `“${flat}”`;
}
