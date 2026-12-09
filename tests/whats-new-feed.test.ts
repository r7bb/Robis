import { describe, expect, test } from 'bun:test';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import { FEED_ENTRIES, whatsNewFeed } from '@robis/web/features/landing/whats-new-feed.ts';

/**
 * What's new as an Atom feed, for a feed reader: the newest entries, each
 * linked to its own anchor, its brief as the summary, and every word
 * escaped so a quote or an ampersand cannot break the XML.
 */

const origin = new URL('https://robis.example');

describe('the what’s new feed', () => {
  test('an Atom feed of the newest entries, each linked to its anchor', () => {
    const xml = whatsNewFeed(
      [
        { title: 'Mute a chat room', date: '2026-12-09', brief: 'Quiet a room.' },
        { title: 'Older', date: '2026-12-01', brief: 'Before.' },
      ],
      origin,
    );
    expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>')).toBe(true);
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(xml).toContain('<link rel="self" href="https://robis.example/whats-new/feed.xml"/>');
    expect(xml).toContain('<updated>2026-12-09T00:00:00Z</updated>');
    expect(xml).toContain('<link href="https://robis.example/whats-new#mute-a-chat-room"/>');
    expect(xml).toContain('<summary>Quiet a room.</summary>');
    expect(xml.match(/<entry>/g)).toHaveLength(2);
  });

  test('quotes, ampersands and angle brackets are escaped', () => {
    const xml = whatsNewFeed(
      [{ title: 'Fix <b> & "quotes"', date: '2026-12-09', brief: 'A < B & C > D' }],
      origin,
    );
    expect(xml).toContain('<title>Fix &lt;b&gt; &amp; &quot;quotes&quot;</title>');
    expect(xml).toContain('<summary>A &lt; B &amp; C &gt; D</summary>');
    expect(xml).not.toContain('<b>');
  });

  test('the real changelog makes a feed of at most the newest few, each id unique', () => {
    const xml = whatsNewFeed(CHANGELOG, origin);
    const ids = [...xml.matchAll(/<id>([^<]+)<\/id>/g)].map((m) => m[1]);
    // The feed's own id, then one for each entry.
    expect(ids.length).toBe(Math.min(CHANGELOG.length, FEED_ENTRIES) + 1);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
