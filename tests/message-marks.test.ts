import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  findWebLinks,
  hasMessageBlocks,
  hiddenHost,
  type Inline,
  type MessageBlock,
  messageMarks,
  parseInline,
  parseMessageMentions,
  plainExcerpt,
  plainText,
  plainWords,
  resolveMessageMentions,
} from '@robis/shared';
import { namesMe } from '@robis/web/features/chat/chat-place.ts';
import { previewOf } from '@robis/web/features/chat/room-tabs.ts';
import { quotePreview } from '@robis/web/lib/quote-preview.ts';
import { markForKey, wrapSelection } from '@robis/web/lib/text-box-marks.ts';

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

  test('reads a message as the app draws it, link words and the real site included', () => {
    expect(plainWords('*a [b* c](http://x.io)')).toBe('a [b c](http://x.io)');
    expect(plainWords('[https://bank.com](https://e.io/a)')).toBe('https://bank.com (e.io)');
    expect(plainWords('[click](javascript:alert)')).toBe('[click](javascript:alert)');
    expect(plainWords('- one\n- **two**')).toBe('one\ntwo');
  });

  test('agrees with the drawn words over many written lines', () => {
    const bits = [
      '*',
      '**',
      '_',
      '`',
      '[',
      ']',
      '(',
      ')',
      'a',
      'b ',
      ' ',
      'https://x.io',
      '@boss',
      '\n',
      '> ',
      '- ',
      '```',
      'RB-1',
      '](https://e.io/p)',
      'bank.com',
    ];
    let seed = 7;
    const next = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed;
    };
    for (let run = 0; run < 2_000; run += 1) {
      const length = 1 + (next() % 14);
      const text = Array.from({ length }, () => bits[next() % bits.length]).join('');
      const squeeze = (words: string) => words.replace(/\s+/g, '');
      expect(squeeze(plainWords(text))).toBe(squeeze(drawnWords(text)));
    }
  });
});

/**
 * The words `formatted-text.tsx` draws, read piece by piece the way it
 * draws them, without React: what the plain words must match.
 */
function drawnWords(text: string): string {
  const label = (pieces: readonly Inline[]): string =>
    pieces
      .map((piece) =>
        piece.kind === 'strong' || piece.kind === 'em'
          ? label(piece.children)
          : piece.kind === 'code'
            ? piece.text
            : plainText([piece]),
      )
      .join('');
  const inline = (pieces: readonly Inline[]): string =>
    pieces
      .map((piece) => {
        switch (piece.kind) {
          case 'text':
          case 'code':
            return piece.text;
          case 'strong':
          case 'em':
            return inline(piece.children);
          case 'issue':
            return piece.key;
          case 'url':
            return piece.url;
          default: {
            if (piece.href === null) return plainText(piece.children);
            const site = hiddenHost(plainText(piece.children), piece.href);
            return `${label(piece.children)}${site === null ? '' : ` (${site})`}`;
          }
        }
      })
      .join('');
  return messageMarks(text)
    .blocks.map((block) => {
      if (block.kind === 'code') return block.text;
      const rows = block.kind === 'list' ? block.items : block.lines;
      return rows.map(inline).join('');
    })
    .join('');
}

describe('a link’s words that show another site', () => {
  const EVIL = 'https://evil.example/';

  test('name the real one wherever an address sits in them', () => {
    for (const label of [
      'Sign in at https://bank.com',
      'bank.com login',
      'bank.com.',
      'bank.com:443',
      'bank.com@x.io',
      'b\u0430nk.com',
      '(see www.bank.com)',
      'HTTPS://BANK.COM/login',
    ]) {
      expect(hiddenHost(label, EVIL)).toBe('evil.example');
    }
  });

  test('say nothing when the words show no address, or only the real one', () => {
    for (const label of [
      'the design notes',
      'Read v1.2 notes',
      'e.g. this one',
      'Sign in at evil.example',
      'EVIL.example.',
      'www.evil.example:443/login',
    ]) {
      expect(hiddenHost(label, EVIL)).toBeNull();
    }
  });

  test('a mail link names its real address when the words show another, or a site', () => {
    expect(hiddenHost('boss@bank.com', 'mailto:evil@x.io')).toBe('evil@x.io');
    expect(hiddenHost('https://bank.com', 'mailto:evil@x.io')).toBe('evil@x.io');
    expect(hiddenHost('Write to EVIL@x.io', 'mailto:evil@x.io')).toBeNull();
    expect(hiddenHost('Write to us', 'mailto:evil@x.io?subject=hi')).toBeNull();
  });

  test('a very long label is read in linear time', () => {
    const started = performance.now();
    hiddenHost('a.bc '.repeat(100_000), EVIL);
    hiddenHost(`${'['.repeat(200_000)}bank.com`, EVIL);
    expect(performance.now() - started).toBeLessThan(250);
  });
});

describe('names that show, and only those, tell someone', () => {
  test('a name in an address, a link’s words, code or a fence names nobody', () => {
    for (const body of [
      '[docs](https://x.io/@boss)',
      '[ask @boss](https://x.io)',
      'see https://x.io/@boss',
      '`@boss`',
      'before\n```\n@boss\n```\nafter',
    ]) {
      expect(parseMessageMentions(body)).toEqual([]);
    }
  });

  test('a name in words, bold, a quote or a list names them', () => {
    expect(parseMessageMentions('hi @boss')).toEqual(['boss']);
    expect(parseMessageMentions('**@Boss** and _@ada_')).toEqual(['boss', 'ada']);
    expect(parseMessageMentions('> @boss\n- @ada\n1. @cleo')).toEqual(['boss', 'ada', 'cleo']);
    expect(parseMessageMentions('see DEC-12 with @boss')).toEqual(['boss']);
  });

  test('resolves only the names that show, and the chat row agrees', () => {
    const members = [
      { id: '1', username: 'boss' },
      { id: '2', username: 'ada' },
    ];
    expect(resolveMessageMentions('`@boss` @ada', members)).toEqual([members[1]!]);
    expect(namesMe('[x](https://x.io/@boss)', 'boss')).toBe(false);
    expect(namesMe('hi @boss', 'boss')).toBe(true);
  });
});

describe('search excerpts of formatted words', () => {
  const headline = (...words: string[]) => words.map((text) => ({ text, match: true }));

  test('marks come off before the matches are marked again', () => {
    expect(
      plainExcerpt('read **deploy** [notes](https://x.io/deploy) now', headline('deploy')),
    ).toEqual([
      { text: 'read ', match: false },
      { text: 'deploy', match: true },
      { text: ' notes now', match: false },
    ]);
  });

  test('a match only in a link’s address marks nothing, and the rest stays in step', () => {
    expect(
      plainExcerpt('[notes](https://x.io/rollout) and *more* **ship**', headline('rollout')),
    ).toEqual([{ text: 'notes and more ship', match: false }]);
  });

  test('a long one is cut round the first match, never inside a mark', () => {
    const body = `${'**word** '.repeat(30)}the _zeppelin_ lands ${'*after* '.repeat(30)}`;
    const parts = plainExcerpt(body, headline('zeppelin'));
    const text = parts.map((part) => part.text).join('');
    expect(text).not.toContain('*');
    expect(text.split(' ')).toHaveLength(24);
    expect(parts.filter((part) => part.match)).toEqual([{ text: 'zeppelin', match: true }]);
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
    ]) {
      expect(read(path)).toContain('plainWords(');
    }
    expect(read('backend/database/src/search.ts')).toContain('plainExcerpt(');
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
