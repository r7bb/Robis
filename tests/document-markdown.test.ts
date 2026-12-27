import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Inline, parseInline, plainText } from '@robis/web/features/documents/inline-marks.ts';
import { type Block, blocksOf } from '@robis/web/features/documents/markdown-blocks.ts';
import { hiddenHost, isExternal, safeHref } from '@robis/web/features/documents/safe-href.ts';

const PROJECTS = new Set(['RB', 'API']);

/** The pieces' kinds and words, without offsets, to read at a glance. */
function brief(pieces: readonly Inline[]): unknown[] {
  return pieces.map(briefOne);
}

function briefOne(piece: Inline): unknown {
  switch (piece.kind) {
    case 'text':
    case 'code':
      return [piece.kind, piece.text];
    case 'strong':
    case 'em':
      return [piece.kind, brief(piece.children)];
    case 'link':
      return ['link', piece.href, brief(piece.children)];
    case 'url':
      return ['url', piece.href];
    case 'issue':
      return ['issue', piece.key];
  }
}

/** Every href a block would render, however deep. */
function hrefsOf(blocks: readonly Block[]): (string | null)[] {
  const fromPieces = (pieces: readonly Inline[]): (string | null)[] =>
    pieces.flatMap((piece) => {
      if (piece.kind === 'link') return [piece.href, ...fromPieces(piece.children)];
      if (piece.kind === 'url') return [piece.href];
      if (piece.kind === 'strong' || piece.kind === 'em') return fromPieces(piece.children);
      return [];
    });
  return blocks.flatMap((block) => {
    switch (block.kind) {
      case 'heading':
        return fromPieces(block.inline);
      case 'paragraph':
      case 'quote':
        return block.lines.flatMap(fromPieces);
      case 'list':
        return block.items.flatMap((item) => fromPieces(item.inline));
      default:
        return [];
    }
  });
}

describe('marks inside a line', () => {
  test('bold, italic and code are found, the words between kept as text', () => {
    expect(brief(parseInline('Ship **today**, *maybe* with `bun test`.'))).toEqual([
      ['text', 'Ship '],
      ['strong', [['text', 'today']]],
      ['text', ', '],
      ['em', [['text', 'maybe']]],
      ['text', ' with '],
      ['code', 'bun test'],
      ['text', '.'],
    ]);
  });

  test('pieces cover the line end to end, with offsets from where the line starts', () => {
    // Arrange
    const line = 'See [the plan](https://example.com) and RB-142 now';

    // Act
    const pieces = parseInline(line, PROJECTS, 100);

    // Assert
    expect(pieces[0]!.from).toBe(100);
    expect(pieces.at(-1)!.to).toBe(100 + line.length);
    for (const [index, piece] of pieces.entries()) {
      if (index > 0) expect(piece.from).toBe(pieces[index - 1]!.to);
    }
    const link = pieces.find((piece) => piece.kind === 'link');
    expect(link).toMatchObject({ labelFrom: 105, labelTo: 113, href: 'https://example.com' });
  });

  test('a mark with a space inside its edge, or never closed, stays words', () => {
    for (const line of ['2 * 3 * 4', '** not bold **', 'an *open mark', 'a `` pair']) {
      expect(brief(parseInline(line))).toEqual([['text', line]]);
    }
  });

  test('an underscore inside a word is a letter, not italic', () => {
    expect(brief(parseInline('call snake_case_name now'))).toEqual([
      ['text', 'call snake_case_name now'],
    ]);
    expect(brief(parseInline('_soft_ words'))).toEqual([
      ['em', [['text', 'soft']]],
      ['text', ' words'],
    ]);
  });

  test('bold can hold italic and a link', () => {
    expect(brief(parseInline('**go *now* [here](/x)**'))).toEqual([
      [
        'strong',
        [
          ['text', 'go '],
          ['em', [['text', 'now']]],
          ['text', ' '],
          ['link', '/x', [['text', 'here']]],
        ],
      ],
    ]);
  });

  test('issue keys of the workspace’s boards are found, others stay words', () => {
    expect(brief(parseInline('Fixes RB-142 and api-7, not COVID-19', PROJECTS))).toEqual([
      ['text', 'Fixes '],
      ['issue', 'RB-142'],
      ['text', ' and '],
      ['issue', 'API-7'],
      ['text', ', not COVID-19'],
    ]);
  });

  test('a key inside code, an address or a link’s words is not a key of its own', () => {
    const line = '`RB-1` https://x.test/RB-2 [RB-3](/issues)';
    expect(brief(parseInline(line, PROJECTS))).toEqual([
      ['code', 'RB-1'],
      ['text', ' '],
      ['url', 'https://x.test/RB-2'],
      ['text', ' '],
      ['link', '/issues', [['text', 'RB-3']]],
    ]);
  });

  test('a bare address ends before the full stop that ends the sentence', () => {
    expect(brief(parseInline('Read https://robis.me/docs.'))).toEqual([
      ['text', 'Read '],
      ['url', 'https://robis.me/docs'],
      ['text', '.'],
    ]);
  });

  test('the words of the pieces read without their marks', () => {
    expect(plainText(parseInline('**Ship** [it](/x) on `Friday`, RB-4', PROJECTS))).toBe(
      'Ship it on Friday, RB-4',
    );
  });
});

describe('which addresses may be links', () => {
  test('web pages, mail and paths inside Robis may', () => {
    expect(safeHref('https://robis.me')).toBe('https://robis.me');
    expect(safeHref('http://example.com/a?b=c')).toBe('http://example.com/a?b=c');
    expect(safeHref('mailto:ada@example.com')).toBe('mailto:ada@example.com');
    expect(safeHref('/workspaces/1/issues/2')).toBe('/workspaces/1/issues/2');
    expect(safeHref('#risks')).toBe('#risks');
  });

  test('scripts, data, files and other sites written as paths may not', () => {
    for (const url of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      'java\tscript:alert(1)',
      ' javascript:alert(1)',
      'java\u200bscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      '//evil.example',
      '/\\evil.example',
      'relative/path',
      '',
    ]) {
      expect({ url, href: safeHref(url) }).toEqual({ url, href: null });
    }
  });

  test('only web addresses open in a new tab', () => {
    expect(isExternal('https://robis.me')).toBe(true);
    expect(isExternal('/workspaces')).toBe(false);
    expect(isExternal('mailto:a@b.c')).toBe(false);
  });
});

describe('a document laid out for reading', () => {
  test('headings, paragraphs, lists, checklists, quotes, code and dividers', () => {
    // Arrange
    const text = [
      'Launch plan',
      '# Plan',
      'First line',
      'second line',
      '',
      '- milk',
      '  - oat',
      '- [x] book the room',
      '- [ ] send the invite',
      '1. one',
      '2. two',
      '> said once',
      '---',
      '```',
      '<b>not bold</b>',
      '```',
    ].join('\n');

    // Act
    const blocks = blocksOf(text, { title: 'Launch plan' });

    // Assert
    expect(blocks.map((block) => block.kind)).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'quote',
      'rule',
      'code',
    ]);
    expect(blocks[1]).toMatchObject({
      kind: 'paragraph',
      lines: [[{ text: 'First line' }], [{ text: 'second line' }]],
    });
    expect(blocks[2]).toMatchObject({
      kind: 'list',
      ordered: false,
      items: [
        { depth: 0, done: null },
        { depth: 1, done: null },
        { depth: 0, done: true },
        { depth: 0, done: false },
      ],
    });
    expect(blocks[3]).toMatchObject({ kind: 'list', ordered: true, start: 1 });
    expect(blocks[6]).toEqual({ kind: 'code', text: '<b>not bold</b>' });
  });

  test('a code block left open runs to the end, and its lines are never read as marks', () => {
    expect(blocksOf('```\n# not a heading\n- nor a list')).toEqual([
      { kind: 'code', text: '# not a heading\n- nor a list' },
    ]);
  });

  test('an ordered list starts at its first number', () => {
    expect(blocksOf('4. four\n5. five')[0]).toMatchObject({ kind: 'list', start: 4 });
  });

  test('no address that is not safe ever becomes a link', () => {
    // Arrange
    const text = [
      '[click](javascript:alert(document.cookie))',
      '- [x] [run](data:text/html;base64,PHNjcmlwdD4=)',
      '> **[bold](vbscript:msgbox)**',
      '# [head](java\tscript:alert(1))',
      'fine: [ok](https://robis.me) https://robis.me/a',
    ].join('\n');

    // Act
    const hrefs = hrefsOf(blocksOf(text));

    // Assert: the unsafe ones are words or links without an address; only the safe two link.
    expect(hrefs.filter((href) => href !== null)).toEqual([
      'https://robis.me',
      'https://robis.me/a',
    ]);
  });

  test('raw HTML is kept as words', () => {
    const [block] = blocksOf('<img src=x onerror=alert(1)><script>alert(1)</script>');
    expect(block).toMatchObject({
      kind: 'paragraph',
      lines: [[{ kind: 'text', text: '<img src=x onerror=alert(1)><script>alert(1)</script>' }]],
    });
  });
});

describe('the read-only renderer', () => {
  const source = readFileSync(
    join(import.meta.dir, '../frontend/features/documents/markdown-view.tsx'),
    'utf8',
  );

  test('never writes markup from the text: no raw HTML, every link through safeHref', () => {
    expect(source).not.toContain('dangerouslySetInnerHTML');
    expect(source).not.toContain('innerHTML');
    // Every href it renders is one the parser already checked.
    for (const href of source.match(/href=\{[^}]+\}/g) ?? []) {
      expect(href).toMatch(/href=\{(piece\.href|href)\}/);
    }
  });

  test('a ticked item reads as ticked to a screen reader', () => {
    expect(source).toContain('type="checkbox"');
    expect(source).toContain('checked={');
  });
});

describe('lines written to slow the page down', () => {
  /** Milliseconds `parseInline` takes on `line`, best of three. */
  function timed(line: string): number {
    let best = Number.POSITIVE_INFINITY;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      parseInline(line, PROJECTS);
      best = Math.min(best, performance.now() - started);
    }
    return best;
  }

  const LONG = 200_000;

  test('a line of open brackets is read in linear time', () => {
    expect(timed('['.repeat(LONG))).toBeLessThan(250);
  });

  test('a line of unclosed marks is read in linear time', () => {
    expect(timed('*a '.repeat(LONG / 3))).toBeLessThan(250);
    expect(timed('_a '.repeat(LONG / 3))).toBeLessThan(250);
  });

  test('a line of h, or of half addresses, is read in linear time', () => {
    expect(timed('h'.repeat(LONG))).toBeLessThan(250);
    expect(timed(' http:/'.repeat(LONG / 7))).toBeLessThan(250);
  });

  test('a line full of issue keys is read in linear time', () => {
    expect(timed('RB-1 '.repeat(LONG / 5))).toBeLessThan(250);
  });

  test('marks nested thousands deep do not overflow the stack', () => {
    const deep = `${'*_'.repeat(20_000)}x${'_*'.repeat(20_000)}`;
    const pieces = parseInline(deep, PROJECTS);
    expect(plainText(pieces).includes('x')).toBe(true);
    let depth = 0;
    let level: readonly Inline[] = pieces;
    for (;;) {
      const nested = level.find((piece) => piece.kind === 'strong' || piece.kind === 'em');
      if (!nested || !('children' in nested)) break;
      depth += 1;
      level = nested.children;
    }
    expect(depth).toBeLessThanOrEqual(8);
  });

  test('ordinary marks still read inside a very long line', () => {
    const line = `${'word '.repeat(2_000)}**bold** and [a link](https://example.com)`;
    const kinds = parseInline(line, PROJECTS).map((piece) => piece.kind);
    expect(kinds).toContain('strong');
    expect(kinds).toContain('link');
  });
});

describe('a link whose words look like another address', () => {
  test('names the real site when the words show a different one', () => {
    expect(hiddenHost('https://bank.example', 'https://evil.example/login')).toBe('evil.example');
    expect(hiddenHost('www.bank.example', 'https://evil.example')).toBe('evil.example');
    expect(hiddenHost('bank.example/login', 'https://evil.example')).toBe('evil.example');
  });

  test('says nothing when the words are not an address, or show the same site', () => {
    expect(hiddenHost('the design notes', 'https://evil.example')).toBeNull();
    expect(hiddenHost('https://example.com/a', 'https://example.com/b')).toBeNull();
    expect(hiddenHost('www.example.com', 'https://example.com')).toBeNull();
    expect(hiddenHost('Read v1.2 notes', 'https://example.com')).toBeNull();
    expect(hiddenHost('https://bank.example', '/workspaces/1')).toBeNull();
  });
});

describe('an address that cannot be read', () => {
  test('stays words instead of breaking the page', () => {
    expect(() => safeHref('/%')).not.toThrow();
    expect(() => safeHref(`/${'\\'.repeat(3)}`)).not.toThrow();
  });
});
