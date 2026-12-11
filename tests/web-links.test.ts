import { describe, expect, test } from 'bun:test';
import { hasWebLink, splitWebLinks } from '@robis/web/lib/web-links.ts';

describe('web addresses in what people write', () => {
  test('an address becomes a link part, the rest stays text', () => {
    expect(splitWebLinks('See https://robis.me/status for today')).toEqual([
      { text: 'See ' },
      { text: 'https://robis.me/status', href: 'https://robis.me/status' },
      { text: ' for today' },
    ]);
  });

  test('www. without a scheme opens as https', () => {
    expect(splitWebLinks('www.example.com')).toEqual([
      { text: 'www.example.com', href: 'https://www.example.com/' },
    ]);
  });

  test('the sentence keeps its full stop, comma and closing bracket', () => {
    expect(splitWebLinks('Read https://example.com/a.')).toEqual([
      { text: 'Read ' },
      { text: 'https://example.com/a', href: 'https://example.com/a' },
      { text: '.' },
    ]);
    expect(splitWebLinks('(see https://example.com/b), then')).toEqual([
      { text: '(see ' },
      { text: 'https://example.com/b', href: 'https://example.com/b' },
      { text: '), then' },
    ]);
  });

  test('a bracket the address opened stays in it', () => {
    const wiki = 'https://en.wikipedia.org/wiki/Kanban_(development)';
    expect(splitWebLinks(`${wiki} is the one`)[0]).toEqual({ text: wiki, href: wiki });
  });

  test('query strings and fragments are kept whole', () => {
    const address = 'https://example.com/search?q=a&page=2#top';
    expect(splitWebLinks(address)).toEqual([{ text: address, href: address }]);
  });

  test('several addresses, on separate lines too', () => {
    const parts = splitWebLinks('https://a.example\nand http://b.example/x');
    expect(parts.filter((part) => 'href' in part).map((part) => part.text)).toEqual([
      'https://a.example',
      'http://b.example/x',
    ]);
  });

  test('no other scheme ever becomes a link', () => {
    for (const text of [
      'javascript:alert(1)',
      'data:text/html,hi',
      'ftp://example.com/file',
      'mailto:someone@example.com',
      'file:///etc/hosts',
    ]) {
      expect(hasWebLink(text)).toBe(false);
    }
  });

  test('a scheme with nothing after it, or a host with no dot, stays text', () => {
    expect(hasWebLink('starts with https:// always')).toBe(false);
    expect(hasWebLink('try http://intranet')).toBe(false);
    expect(hasWebLink('http://localhost:3000/board')).toBe(true);
  });

  test('an address inside a word or an email is not picked out', () => {
    expect(hasWebLink('name@www.example.com')).toBe(false);
    expect(hasWebLink('xhttps://example.com')).toBe(false);
  });

  test('quotes and angle brackets end an address', () => {
    expect(splitWebLinks('"https://example.com/q"')).toEqual([
      { text: '"' },
      { text: 'https://example.com/q', href: 'https://example.com/q' },
      { text: '"' },
    ]);
    expect(splitWebLinks('<https://example.com>')[1]).toEqual({
      text: 'https://example.com',
      href: 'https://example.com/',
    });
  });

  test('an address with a name before an @ is never a link: it opens somewhere else than it reads', () => {
    expect(hasWebLink('https://bank.example@other.example/login')).toBe(false);
    expect(hasWebLink('https://user:pass@example.com')).toBe(false);
  });

  test('an address ending in a long run of brackets is trimmed in a blink', () => {
    const text = `http://a.example/${')'.repeat(50_000)}`;
    const started = performance.now();
    const [link] = splitWebLinks(text);
    expect(performance.now() - started).toBeLessThan(200);
    expect(link).toEqual({ text: 'http://a.example/', href: 'http://a.example/' });
  });

  test('text with no address comes back whole', () => {
    expect(splitWebLinks('Nothing to open here.')).toEqual([{ text: 'Nothing to open here.' }]);
    expect(splitWebLinks('')).toEqual([{ text: '' }]);
  });
});
