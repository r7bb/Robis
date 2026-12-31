import { createHash } from 'node:crypto';

/**
 * The version of a document's text that a confirmation is for: the sha256
 * of the words exactly as a reader is given them (`documentText`), as 64
 * hex characters. Any change to the words, a space included, is a new
 * version; the same words always hash the same.
 */
export function textHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
