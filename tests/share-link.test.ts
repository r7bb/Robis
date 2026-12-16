import { describe, expect, test } from 'bun:test';
import { shareFromQuery } from '@robis/web/lib/share-link.ts';

/** A link that opens the share page filled in: what it carries, and what it may not. */
describe('a share made by a link', () => {
  test('reads the title, words and web address, trimmed', () => {
    expect(
      shareFromQuery(
        '?title=%20Fix%20the%20footer%20&text=It%20overlaps&url=https://example.com/a?b=1',
      ),
    ).toEqual({ title: 'Fix the footer', text: 'It overlaps', url: 'https://example.com/a?b=1' });
  });

  test('a link with nothing in it is no share', () => {
    expect(shareFromQuery('')).toBeNull();
    expect(shareFromQuery('?title=%20%20&other=1')).toBeNull();
  });

  test('keeps only an address on the web', () => {
    expect(shareFromQuery('?url=javascript:alert(1)')).toBeNull();
    expect(shareFromQuery('?title=Note&url=data:text/html,hi')).toEqual({
      title: 'Note',
      text: '',
      url: '',
    });
    expect(shareFromQuery('?url=http://example.com')?.url).toBe('http://example.com/');
  });

  test('cuts each part to the length a share from another app keeps', () => {
    const long = 'a'.repeat(2500);
    expect(shareFromQuery(`?text=${long}`)?.text).toHaveLength(2000);
  });
});

describe('what a link may not slip in', () => {
  test('an address with a name or password in it, or a line break, is dropped; others are tidied', () => {
    expect(shareFromQuery('?title=t&url=https://bank.example@evil.example/')?.url).toBe('');
    // An escaped line break in the address itself is kept as written.
    expect(
      shareFromQuery(`?title=t&url=${encodeURIComponent('https://a.example/x%0Ay')}`)?.url,
    ).toBe('https://a.example/x%0Ay');
    expect(shareFromQuery(`?title=t&url=${encodeURIComponent('https://a.example/\nb')}`)?.url).toBe(
      '',
    );
    expect(shareFromQuery('?url=HTTPS://A.Example')?.url).toBe('https://a.example/');
  });

  test('control and direction marks come out; the words keep their line breaks', () => {
    const rlo = String.fromCodePoint(0x202e);
    const shared = shareFromQuery(
      `?title=${encodeURIComponent(`Pay${rlo}fdp.exe\u0007`)}&text=${encodeURIComponent('one\ntwo\u0000')}`,
    );
    expect(shared?.title).toBe('Payfdp.exe');
    expect(shared?.text).toBe('one\ntwo');
  });

  test('a cut never splits a character in two', () => {
    const text = `${'a'.repeat(1999)}😀`;
    expect(shareFromQuery(`?text=${encodeURIComponent(text)}`)?.text).toBe(text);
    const over = `${'a'.repeat(1999)}😀😀`;
    expect(shareFromQuery(`?text=${encodeURIComponent(over)}`)?.text).toBe(text);
  });
});
