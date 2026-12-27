import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plainWords } from '@robis/shared';
import { previewOf } from '@robis/web/features/chat/room-tabs.ts';
import { type Inline, parseInline, plainText } from '@robis/web/features/documents/inline-marks.ts';
import { hiddenHost } from '@robis/web/features/documents/safe-href.ts';
import { hasMessageBlocks, type MessageBlock, messageMarks } from '@robis/web/lib/message-marks.ts';
import { quotePreview } from '@robis/web/lib/quote-preview.ts';
import { markForKey, wrapSelection } from '@robis/web/lib/text-box-marks.ts';
import { findWebLinks } from '@robis/web/lib/web-links.ts';

const PROJECTS = new Set(['RB', 'API']);

/** The pieces' kinds and words, without offsets, to read at a glance. */
function brief(pieces: readonly Inline[]): unknown[] {
  return pieces.map((piece) => {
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
      default:
        return ['issue', piece.key];
    }
  });
}

function blocksOf(body: string, options = {}): unknown[] {
  return messageMarks(body, { prefixes: PROJECTS, ...options }).blocks.map(briefBlock);
}

function briefBlock(block: MessageBlock): unknown {
  switch (block.kind) {
    case 'lines':
    case 'quote':
      return [block.kind, block.lines.map(brief)];
    case 'list':
      return [block.ordered ? 'ol' : 'ul', block.start, block.items.map(brief)];
    case 'code':
      return ['code', block.text];
  }
}

/** The one line of a message with no blocks. */
function line(body: string): unknown {
  const [block, ...rest] = blocksOf(body) as [unknown[], ...unknown[]];
  expect(rest).toEqual([]);
  expect(block[0]).toBe('lines');
  return (block[1] as unknown[])[0];
}

describe('marks inside a message', () => {
  test('bold, italic, code and a link are each read', () => {
    expect(line('**done**')).toEqual([['strong', [['text', 'done']]]]);
    expect(line('*soon*')).toEqual([['em', [['text', 'soon']]]]);
    expect(line('_soon_')).toEqual([['em', [['text', 'soon']]]]);
    expect(line('run `make test`')).toEqual([
      ['text', 'run '],
      ['code', 'make test'],
    ]);
    expect(line('[the notes](https://example.com/notes)')).toEqual([
      ['link', 'https://example.com/notes', [['text', 'the notes']]],
    ]);
  });

  test('marks inside code stay as typed', () => {
    expect(line('`**not bold** [x](https://a.example) RB-1`')).toEqual([
      ['code', '**not bold** [x](https://a.example) RB-1'],
    ]);
  });

  test('issue keys are read beside and inside marks', () => {
    expect(line('**RB-12** and API-3')).toEqual([
      ['strong', [['issue', 'RB-12']]],
      ['text', ' and '],
      ['issue', 'API-3'],
    ]);
    expect(line('*see RB-4*')).toEqual([
      [
        'em',
        [
          ['text', 'see '],
          ['issue', 'RB-4'],
        ],
      ],
    ]);
  });

  test('handles and decision keys stay in the words, for the caller to mark', () => {
    expect(line('**@ada** look at DEC-12')).toEqual([
      ['strong', [['text', '@ada']]],
      ['text', ' look at DEC-12'],
    ]);
    expect(line('_ask @ada_')).toEqual([['em', [['text', 'ask @ada']]]]);
    expect(line('ask @ada_bob')).toEqual([['text', 'ask @ada_bob']]);
  });

  test('a key or a handle inside a link’s words stays part of the link', () => {
    expect(line('[RB-12 for @ada](https://example.com)')).toEqual([
      ['link', 'https://example.com', [['text', 'RB-12 for @ada']]],
    ]);
  });

  test('a bare address stays one link, its keys and underscores included', () => {
    expect(line('see https://example.com/RB-1/a_b_c now')).toEqual([
      ['text', 'see '],
      ['url', 'https://example.com/RB-1/a_b_c'],
      ['text', ' now'],
    ]);
    expect(line('**www.example.com**')).toEqual([
      ['strong', [['url', 'https://www.example.com/']]],
    ]);
  });

  test('an address that may not be a link stays as it was typed', () => {
    expect(line('[click](javascript:alert)')).toEqual([['text', '[click](javascript:alert)']]);
    expect(line('[click](data:text/html,hi)')).toEqual([['text', '[click](data:text/html,hi)']]);
  });

  test('bare addresses are counted in reading order, for the chips a workspace shows', () => {
    const marks = messageMarks('a https://a.example **b https://b.example**\nhttps://c.example');
    expect([...marks.addressesBefore.values()]).toEqual([0, 1, 2]);
  });
});

describe('a link whose words show another site', () => {
  test('names the real one', () => {
    const [block] = messageMarks('[https://bank.example](https://evil.example)').blocks;
    if (block?.kind !== 'lines') throw new Error('not lines');
    const [piece] = block.lines[0]!;
    expect(piece?.kind).toBe('link');
    if (piece?.kind !== 'link' || piece.href === null) throw new Error('not a link');
    expect(hiddenHost(plainText(piece.children), piece.href)).toBe('evil.example');
  });
});

describe('blocks in a message', () => {
  test('a plain message is its lines, exactly as typed', () => {
    const body = 'Morning all\n\n  two spaces in, and a blank line above\nlast line';
    expect(hasMessageBlocks(body)).toBe(false);
    expect(blocksOf(body)).toEqual([
      [
        'lines',
        [
          [['text', 'Morning all']],
          [],
          [['text', '  two spaces in, and a blank line above']],
          [['text', 'last line']],
        ],
      ],
    ]);
  });

  test('a fenced block is code, its marks and keys as typed', () => {
    const body = 'before\n```ts\nconst a = **b**; // RB-1\n  indented\n```\nafter';
    expect(hasMessageBlocks(body)).toBe(true);
    expect(blocksOf(body)).toEqual([
      ['lines', [[['text', 'before']]]],
      ['code', 'const a = **b**; // RB-1\n  indented'],
      ['lines', [[['text', 'after']]]],
    ]);
  });

  test('a fence left open is words, not code to the end', () => {
    expect(hasMessageBlocks('```\nnot closed')).toBe(false);
    expect(blocksOf('```\nnot closed')).toEqual([
      ['lines', [[['text', '```']], [['text', 'not closed']]]],
    ]);
  });

  test('quote lines are one quote, with their marks', () => {
    expect(blocksOf('> she said\n> **ship it**\nok')).toEqual([
      ['quote', [[['text', 'she said']], [['strong', [['text', 'ship it']]]]]],
      ['lines', [[['text', 'ok']]]],
    ]);
  });

  test('dash and number lines are lists', () => {
    expect(blocksOf('- one\n- *two*\n\n3. three\n4. RB-4')).toEqual([
      ['ul', 1, [[['text', 'one']], [['em', [['text', 'two']]]]]],
      ['ol', 3, [[['text', 'three']], [['issue', 'RB-4']]]],
    ]);
  });

  test('blocks can be turned off, where only words fit', () => {
    expect(blocksOf('- one\n> two', { blocks: false })).toEqual([
      ['lines', [[['text', '- one']], [['text', '> two']]]],
    ]);
  });

  test('a dash or a number inside a sentence is not a list', () => {
    expect(hasMessageBlocks('Costs -5 today\n2024 was long\n>not a quote')).toBe(false);
  });
});

describe('words written to slow the page down', () => {
  const LONG = 200_000;

  function timed(body: string): number {
    let best = Number.POSITIVE_INFINITY;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      messageMarks(body, { prefixes: PROJECTS });
      plainWords(body);
      best = Math.min(best, performance.now() - started);
    }
    return best;
  }

  test('a line of open brackets, unclosed marks or backticks is read in linear time', () => {
    expect(timed('['.repeat(LONG))).toBeLessThan(250);
    expect(timed('*a '.repeat(LONG / 3))).toBeLessThan(250);
    expect(timed('_a '.repeat(LONG / 3))).toBeLessThan(250);
    expect(timed('`'.repeat(LONG))).toBeLessThan(250);
    expect(timed('`a '.repeat(LONG / 3))).toBeLessThan(250);
  });

  test('many brackets sharing one long address are read in linear time', () => {
    const half = LONG / 2;
    const body = `${'['.repeat(half)}a](${'b'.repeat(half)})`;
    expect(timed(body)).toBeLessThan(250);
    let best = Number.POSITIVE_INFINITY;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      parseInline(body, PROJECTS);
      best = Math.min(best, performance.now() - started);
    }
    expect(best).toBeLessThan(250);
  });

  test('a body of many lines, fences and addresses is read in linear time', () => {
    expect(timed('```\n'.repeat(LONG / 4))).toBeLessThan(250);
    expect(timed('> - 1. '.repeat(LONG / 7))).toBeLessThan(250);
    expect(timed(' www.a'.repeat(LONG / 6))).toBeLessThan(250);
  });
});

describe('plain words, where a message travels as text', () => {
  test('marks come off', () => {
    expect(plainWords('**done** and *soon* and _later_ with `code`')).toBe(
      'done and soon and later with code',
    );
    expect(plainWords('read [the notes](https://example.com/notes) first')).toBe(
      'read the notes first',
    );
  });

  test('fences and quote marks come off, code inside stays as typed', () => {
    expect(plainWords('look:\n```\nconst a = **b**;\n```\n> quoted **bold**')).toBe(
      'look:\nconst a = **b**;\nquoted bold',
    );
  });

  test('words that only look like marks stay', () => {
    expect(plainWords('5 * 3 = 15, snake_case_name, a ** b')).toBe(
      '5 * 3 = 15, snake_case_name, a ** b',
    );
    expect(plainWords('https://example.com/a_b_*c* stays')).toBe(
      'https://example.com/a_b_*c* stays',
    );
    expect(plainWords('```\nleft open')).toBe('```\nleft open');
  });

  test('a plain message is unchanged', () => {
    const body = 'Morning @ada, RB-12 is in review.\n\nSee https://example.com/x?a=1';
    expect(plainWords(body)).toBe(body);
  });

  test('reads lines as the app draws them', () => {
    const lines = [
      '**bold** *em* `code` [link](https://example.com)',
      'nested **bold _and em_ inside**',
      'snake_case and __double__',
      'a [label **with bold**](https://example.com) here',
      '**RB-1** and @ada',
      '*not closed and **bold**',
    ];
    for (const text of lines) {
      expect(plainWords(text)).toBe(plainText(parseInline(text)));
    }
  });
});

describe('previews in the app', () => {
  test('a room’s last message and a quote read without marks', () => {
    const message = {
      authorName: 'Ada Lovelace',
      body: '**Ship** `v2` [today](https://a.example)',
      image: null,
    };
    expect(previewOf(message)).toBe('Ada: Ship v2 today');
    expect(quotePreview('> **ship** it')).toBe('“ship it”');
  });

  test('the places that send words out take the marks off', () => {
    const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
    for (const path of [
      'backend/api/src/routes/message-mentions.ts',
      'backend/api/src/routes/message-replies.ts',
      'backend/api/src/routes/asks.ts',
      'backend/api/src/routes/reminders.ts',
      'backend/worker/src/notify.ts',
      'backend/worker/src/notify-document-comment.ts',
      'backend/worker/src/chat-post.ts',
      'backend/database/src/search.ts',
    ]) {
      expect(read(path)).toContain('plainWords(');
    }
  });
});

describe('Mod+B and Mod+I in a text box', () => {
  const keys = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  test('are read with either modifier, and nothing else is', () => {
    expect(markForKey({ ...keys, key: 'b', metaKey: true })).toBe('**');
    expect(markForKey({ ...keys, key: 'B', ctrlKey: true })).toBe('**');
    expect(markForKey({ ...keys, key: 'i', metaKey: true })).toBe('*');
    expect(markForKey({ ...keys, key: 'b' })).toBeNull();
    expect(markForKey({ ...keys, key: 'b', metaKey: true, shiftKey: true })).toBeNull();
    expect(markForKey({ ...keys, key: 'Enter', metaKey: true })).toBeNull();
  });

  test('wrap the selection, keeping it on the same words', () => {
    expect(wrapSelection('ship it now', 5, 7, '**')).toEqual({
      value: 'ship **it** now',
      start: 7,
      end: 9,
    });
    expect(wrapSelection('ship it now', 5, 7, '*')).toEqual({
      value: 'ship *it* now',
      start: 6,
      end: 8,
    });
  });

  test('take the marks off words that have them', () => {
    expect(wrapSelection('ship **it** now', 7, 9, '**')).toEqual({
      value: 'ship it now',
      start: 5,
      end: 7,
    });
  });

  test('with nothing selected, leave the caret between the marks', () => {
    expect(wrapSelection('ab', 1, 1, '**')).toEqual({ value: 'a****b', start: 3, end: 3 });
  });
});

describe('web addresses found once', () => {
  test('give where each sits and where it goes', () => {
    expect(findWebLinks('see www.example.com, then https://a.example/x).')).toEqual([
      { start: 4, end: 19, href: 'https://www.example.com/' },
      { start: 26, end: 45, href: 'https://a.example/x' },
    ]);
  });
});

describe('how the words are drawn', () => {
  const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
  const drawn = [
    'frontend/components/formatted-text.tsx',
    'frontend/components/comment-words.tsx',
    'frontend/features/chat/message-body.tsx',
  ].map(read);

  test('never as markup', () => {
    for (const source of drawn) {
      expect(source).not.toContain('dangerouslySetInnerHTML');
      expect(source).not.toContain('innerHTML');
    }
  });

  test('a link to another site opens in a new tab, held apart, and names a hidden site', () => {
    const [formatted] = drawn;
    expect(formatted).toContain("rel: 'noopener noreferrer nofollow ugc'");
    expect(formatted).toContain('hiddenHost(words, href)');
  });

  test('the chat box and the comment box answer to Mod+B and Mod+I', () => {
    for (const path of [
      'frontend/features/chat/composer.tsx',
      'frontend/components/comment-thread.tsx',
    ]) {
      const source = read(path);
      expect(source).toContain('aria-keyshortcuts={MARK_SHORTCUTS}');
      expect(source).toContain('wrapOnMarkKey(event');
    }
  });
});
