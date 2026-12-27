import { findIssueKeys } from '@robis/shared';

/**
 * Issue keys in what people write (REL-4), so chat and documents can link
 * them to the issue. Only a prefix that is one of the workspace's project
 * keys counts, so "COVID-19" or "B-52" stays plain text. Text is split,
 * never parsed as markup: a part is either plain text or a key.
 */

export type TextPart = { text: string } | { key: string };

export function splitIssueKeys(text: string, prefixes: ReadonlySet<string>): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const { start, end, key } of findIssueKeys(text, prefixes)) {
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ key });
    last = end;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts.length > 0 ? parts : [{ text }];
}

/** What a Discuss button puts in the message box: the key, ready to talk about it. */
export function discussDraft(key: string): string {
  return `${key} `;
}
