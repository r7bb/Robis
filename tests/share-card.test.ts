import { describe, expect, test } from 'bun:test';
import {
  cardDate,
  cardText,
  DETAIL_MAX,
  TITLE_MAX,
} from '@robis/web/features/share-card/card-text.ts';
import { siteOrigin } from '@robis/web/lib/site-origin.ts';

/** Share cards: the picture another site shows for a Robis link, and the address it is fetched from. */

describe('share card text', () => {
  test('one line of plain words, cut at a word with an ellipsis', () => {
    expect(cardText('  A live\n whiteboard ', TITLE_MAX)).toBe('A live whiteboard');
    const long = 'word '.repeat(60);
    const cut = cardText(long, TITLE_MAX);
    expect(cut.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(cut.endsWith('word…')).toBe(true);
    expect(cardText('x'.repeat(400), DETAIL_MAX)).toHaveLength(DETAIL_MAX);
  });

  test('a date as the card shows it, and nothing for a bad one', () => {
    expect(cardDate('2026-12-02')).toBe('2 December 2026');
    expect(cardDate('soon')).toBe('');
  });
});

describe('the site’s address', () => {
  test('the origin of WEB_ORIGIN, or the local stack when it is missing or odd', () => {
    expect(siteOrigin('https://robis.me/some/path').href).toBe('https://robis.me/');
    expect(siteOrigin(undefined).href).toBe('http://localhost:3000/');
    expect(siteOrigin('javascript:alert(1)').href).toBe('http://localhost:3000/');
    expect(siteOrigin('not a url').href).toBe('http://localhost:3000/');
  });
});
