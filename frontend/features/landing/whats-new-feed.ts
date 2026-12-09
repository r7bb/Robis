import { entrySlug } from './whats-new-search.ts';

/**
 * What's new as an Atom feed (RFC 4287), for anyone who follows it in a
 * feed reader: the newest entries, newest first, each linked to its own
 * anchor on the page, with its brief as the summary. Every piece of text is
 * escaped, so nothing an entry says can break the XML. No React, so tested
 * alone; served by app/whats-new/feed.xml.
 */

/** As many entries as a reader needs to catch up; the page has the rest. */
export const FEED_ENTRIES = 50;

type FeedEntry = { title: string; date: string; brief: string };

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

const escapeXml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]!);

/** A changelog day as Atom's time: midnight that day, UTC. */
const atomTime = (date: string) => `${date}T00:00:00Z`;

export function whatsNewFeed(entries: readonly FeedEntry[], origin: URL): string {
  const base = origin.origin;
  const page = `${base}/whats-new`;
  const newest = entries.slice(0, FEED_ENTRIES);
  const updated = atomTime(newest[0]?.date ?? '1970-01-01');
  const items = newest.map((entry) => {
    const link = `${page}#${entrySlug(entry.title)}`;
    return [
      '  <entry>',
      `    <title>${escapeXml(entry.title)}</title>`,
      `    <link href="${escapeXml(link)}"/>`,
      `    <id>${escapeXml(link)}</id>`,
      `    <updated>${atomTime(entry.date)}</updated>`,
      `    <summary>${escapeXml(entry.brief)}</summary>`,
      '  </entry>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '  <title>Robis: what’s new</title>',
    `  <link href="${escapeXml(page)}"/>`,
    `  <link rel="self" href="${escapeXml(`${page}/feed.xml`)}"/>`,
    `  <id>${escapeXml(page)}</id>`,
    `  <updated>${updated}</updated>`,
    '  <author><name>Robis</name></author>',
    ...items,
    '</feed>',
    '',
  ].join('\n');
}
