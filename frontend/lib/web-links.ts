import { findWebLinks } from '@robis/shared';

/**
 * Web addresses in what people write (chat, the feed, comments, issue
 * descriptions), so each can be a link that opens in a new tab. Text is
 * split, never parsed as markup: a part is either plain text or a link
 * (found by `findWebLinks` in `@robis/shared`).
 */

export type LinkPart = { text: string } | { text: string; href: string };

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
