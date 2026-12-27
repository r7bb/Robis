import { describe, expect, test } from 'bun:test';
import { MARK_TILES } from '@robis/web/components/brand/mark.ts';
import {
  deliveryOf,
  newestOwnId,
  readByLine,
  readersOf,
  withSentMessage,
} from '@robis/web/features/chat/receipts.ts';
import { continuesRun, placeInRun, RUN_WINDOW_MS } from '@robis/web/features/chat/runs.ts';
import type { ChatMessage, MessagePage } from '@robis/web/features/chat/types.ts';
import {
  WALLPAPER_OPACITY,
  wallpaperSvg,
  wallpaperUrl,
} from '@robis/web/features/chat/wallpaper.ts';

/**
 * Chat as bubbles: runs of one person's messages, the ticks and "Read by"
 * on your own, the bubble shown while a message is on its way giving way to
 * the server's copy, and the Robis wallpaper behind it all.
 */

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 23, 9, minutes)).toISOString();

function message(id: string, authorId: string, createdAt: string): ChatMessage {
  return {
    id,
    channelId: 'room',
    body: `words ${id}`,
    createdAt,
    editedAt: null,
    authorId,
    authorName: authorId,
    image: null,
    reactions: [],
    pinnedAt: null,
    saved: false,
    replyTo: null,
    ask: null,
    poll: null,
  };
}

describe('runs', () => {
  test('consecutive messages from one person within a few minutes are one run', () => {
    expect(
      continuesRun({ authorId: 'ana', createdAt: at(1) }, { authorId: 'ana', createdAt: at(0) }),
    ).toBe(true);
  });

  test('another person, a long pause or nothing before starts a new run', () => {
    expect(
      continuesRun({ authorId: 'ben', createdAt: at(1) }, { authorId: 'ana', createdAt: at(0) }),
    ).toBe(false);
    const later = new Date(Date.parse(at(0)) + RUN_WINDOW_MS).toISOString();
    expect(
      continuesRun({ authorId: 'ana', createdAt: later }, { authorId: 'ana', createdAt: at(0) }),
    ).toBe(false);
    expect(continuesRun({ authorId: 'ana', createdAt: at(0) }, undefined)).toBe(false);
  });

  test('only the first of a run starts it and only the last ends it', () => {
    const said = [
      { authorId: 'ana', createdAt: at(0) },
      { authorId: 'ana', createdAt: at(1) },
      { authorId: 'ana', createdAt: at(2) },
      { authorId: 'ben', createdAt: at(3) },
    ];
    expect(said.map((_, index) => placeInRun(said, index))).toEqual([
      { first: true, last: false },
      { first: false, last: false },
      { first: false, last: true },
      { first: true, last: true },
    ]);
  });
});

describe('receipts', () => {
  const readers = [
    { userId: 'ben', lastReadAt: at(10) },
    { userId: 'cai', lastReadAt: at(4) },
  ];

  test('a message is read by whoever has read up to it or past it', () => {
    expect(readersOf(at(4), readers).map((r) => r.userId)).toEqual(['ben', 'cai']);
    expect(readersOf(at(5), readers).map((r) => r.userId)).toEqual(['ben']);
    expect(readersOf(at(11), readers)).toEqual([]);
  });

  test('two ticks once the server has it, in the accent once someone read it', () => {
    expect(deliveryOf(at(11), readers)).toBe('delivered');
    expect(deliveryOf(at(9), readers)).toBe('read');
    expect(deliveryOf(at(9), [])).toBe('delivered');
  });

  test('"Read by" names one or two, then counts', () => {
    expect(readByLine(['Ben'])).toBe('Read by Ben');
    expect(readByLine(['Ben', 'Cai'])).toBe('Read by Ben and Cai');
    expect(readByLine(['Ben', 'Cai', 'Dev'])).toBe('Read by 3');
  });

  test('"Read by" in Spanish', () => {
    expect(readByLine(['Ben'], 'es')).toBe('Leído por Ben');
    expect(readByLine(['Ben', 'Cai'], 'es')).toBe('Leído por Ben y Cai');
    expect(readByLine(['Ben', 'Cai', 'Dev'], 'es')).toBe('Leído por 3');
  });

  test('the receipt goes under your newest message, a picture included', () => {
    const list = [message('1', 'me', at(0)), message('2', 'ben', at(1)), message('3', 'me', at(2))];
    expect(newestOwnId(list, 'me')).toBe('3');
    expect(newestOwnId(list.slice(0, 2), 'me')).toBe('1');
    expect(newestOwnId(list, null)).toBeNull();
    expect(newestOwnId([message('4', 'ben', at(3))], 'me')).toBeNull();
  });
});

describe('a sent message takes its place', () => {
  const page = (messages: ChatMessage[]): MessagePage => ({ messages, nextCursor: null });

  test('the server’s copy goes first in the newest page', () => {
    const before = { pages: [page([message('1', 'ben', at(0))])], pageParams: [undefined] };
    const sent = message('2', 'me', at(1));
    const after = withSentMessage(before, sent);
    expect(after?.pages[0]?.messages.map((m) => m.id)).toEqual(['2', '1']);
    // The cache is new, never changed in place.
    expect(before.pages[0]?.messages.map((m) => m.id)).toEqual(['1']);
  });

  test('already there from the live feed, it is not shown twice', () => {
    const sent = message('2', 'me', at(1));
    const before = { pages: [page([sent])], pageParams: [undefined] };
    expect(withSentMessage(before, sent)).toBe(before);
    expect(withSentMessage(undefined, sent)).toBeUndefined();
  });
});

describe('the wallpaper', () => {
  test('is drawn from every tile of the Robis mark, in its own colours', () => {
    const svg = wallpaperSvg(WALLPAPER_OPACITY.light);
    for (const tile of MARK_TILES) {
      expect(svg).toContain(tile.d);
      expect(svg).toContain(tile.fill);
    }
  });

  test('is the same on every render, so the server and the browser agree', () => {
    expect(wallpaperSvg(0.1)).toBe(wallpaperSvg(0.1));
  });

  test('is a few percent at most, and fainter on a dark page, so the conversation reads first', () => {
    expect(WALLPAPER_OPACITY.light).toBeLessThanOrEqual(0.05);
    expect(WALLPAPER_OPACITY.dark).toBeLessThan(WALLPAPER_OPACITY.light);
    expect(wallpaperSvg(WALLPAPER_OPACITY.dark)).toContain(`opacity="${WALLPAPER_OPACITY.dark}"`);
  });

  test('is a self-contained data URI, with no file or address to fetch', () => {
    const url = wallpaperUrl(0.1);
    expect(url.startsWith('url("data:image/svg+xml,')).toBe(true);
    // Quotes inside would end the CSS string early: they are encoded.
    expect(url.slice('url("'.length, -'")'.length)).not.toContain('"');
    const prefix = 'url("data:image/svg+xml,';
    expect(decodeURIComponent(url.slice(prefix.length, -2))).toBe(wallpaperSvg(0.1));
    expect(url).not.toMatch(/https?%3A%2F%2F(?!www\.w3\.org)/);
  });
});
