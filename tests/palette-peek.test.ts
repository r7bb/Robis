import { describe, expect, test } from 'bun:test';
import {
  caretAtEnd,
  firstLines,
  PEEK_CHARS,
  PEEK_LINES,
  PEEK_MIN_WIDTH,
  PEEK_WIDE_QUERY,
  peekKeyDecision,
  peekOf,
  personPeek,
} from '@robis/web/lib/palette-peek.ts';
import { type WorkspaceSources, workspaceCommands } from '@robis/web/lib/workspace-commands.ts';

/** Quick look in the command palette: which rows have one, what the keys do, what it says. */

const key = (
  name: string,
  held: Partial<Record<'ctrl' | 'meta' | 'alt' | 'shift', boolean>> = {},
) => ({
  key: name,
  ctrlKey: held.ctrl ?? false,
  metaKey: held.meta ?? false,
  altKey: held.alt ?? false,
  shiftKey: held.shift ?? false,
});

const closed = { open: false, previewable: true, wide: true, caretAtEnd: true };
const open = { ...closed, open: true };

describe('peekKeyDecision', () => {
  test('Right arrow opens the look on a row that has one', () => {
    expect(peekKeyDecision(key('ArrowRight'), closed)).toBe('open');
  });

  test('Right arrow does nothing on a narrow screen', () => {
    expect(peekKeyDecision(key('ArrowRight'), { ...closed, wide: false })).toBe('none');
  });

  test('Right arrow does nothing on a row with nothing to look at', () => {
    expect(peekKeyDecision(key('ArrowRight'), { ...closed, previewable: false })).toBe('none');
  });

  test('Right arrow still moves the caret until it reaches the end of the field', () => {
    expect(peekKeyDecision(key('ArrowRight'), { ...closed, caretAtEnd: false })).toBe('none');
  });

  test('Right arrow with a modifier held is left to the field', () => {
    for (const held of ['ctrl', 'meta', 'alt', 'shift'] as const) {
      expect(peekKeyDecision(key('ArrowRight', { [held]: true }), closed)).toBe('none');
    }
  });

  test('Right arrow with the look open changes nothing', () => {
    expect(peekKeyDecision(key('ArrowRight'), open)).toBe('none');
  });

  test('Left arrow closes an open look and is the field’s otherwise', () => {
    expect(peekKeyDecision(key('ArrowLeft'), open)).toBe('close');
    expect(peekKeyDecision(key('ArrowLeft'), closed)).toBe('none');
    expect(peekKeyDecision(key('ArrowLeft', { shift: true }), open)).toBe('none');
  });

  test('Escape closes an open look first, and is left to the palette otherwise', () => {
    expect(peekKeyDecision(key('Escape'), open)).toBe('close');
    expect(peekKeyDecision(key('Escape'), closed)).toBe('none');
  });

  test('Up and Down are left to the list, so the look follows the highlight', () => {
    expect(peekKeyDecision(key('ArrowDown'), open)).toBe('none');
    expect(peekKeyDecision(key('ArrowUp'), open)).toBe('none');
  });
});

describe('caretAtEnd', () => {
  test('true with the caret after the last letter', () => {
    expect(caretAtEnd({ value: 'rel', selectionStart: 3, selectionEnd: 3 })).toBe(true);
  });

  test('true in an empty field', () => {
    expect(caretAtEnd({ value: '', selectionStart: 0, selectionEnd: 0 })).toBe(true);
  });

  test('false with the caret inside the words', () => {
    expect(caretAtEnd({ value: 'rel', selectionStart: 1, selectionEnd: 1 })).toBe(false);
  });

  test('false with letters selected up to the end', () => {
    expect(caretAtEnd({ value: 'rel', selectionStart: 0, selectionEnd: 3 })).toBe(false);
  });

  test('true when the field cannot say where its caret is', () => {
    expect(caretAtEnd({ value: 'rel', selectionStart: null, selectionEnd: null })).toBe(true);
  });
});

describe('firstLines', () => {
  test('nothing for no text', () => {
    expect(firstLines(null)).toEqual([]);
    expect(firstLines('')).toEqual([]);
    expect(firstLines('\n  \n')).toEqual([]);
  });

  test('skips blank lines and drops Markdown line openers', () => {
    const text = '# Goal\n\n- [ ] Ship it\n* Tell people\n> Quoted\n1. First';
    expect(firstLines(text)).toEqual(['Goal', 'Ship it', 'Tell people', 'Quoted']);
  });

  test(`keeps at most ${PEEK_LINES} lines`, () => {
    const text = ['a', 'b', 'c', 'd', 'e', 'f'].join('\n');
    expect(firstLines(text)).toHaveLength(PEEK_LINES);
  });

  test('cuts the last line with an ellipsis once the letters run out', () => {
    const lines = firstLines('x'.repeat(PEEK_CHARS + 50));
    expect(lines).toHaveLength(1);
    expect(lines[0]?.endsWith('…')).toBe(true);
    expect(lines[0]?.length).toBe(PEEK_CHARS);
  });

  test('counts letters across lines', () => {
    expect(firstLines('abcd\nefgh\nijkl', 4, 6)).toEqual(['abcd', 'e…']);
  });
});

describe('personPeek', () => {
  const now = new Date('2026-12-23T12:00:00Z');

  test('the name, what they do, their bio and their local time', () => {
    const look = personPeek(
      'Ada',
      { title: 'Engineer', pronouns: 'she/her', bio: '  Builds things.  ', zone: 'UTC' },
      now,
    );
    expect(look.name).toBe('Ada');
    expect(look.title).toBe('Engineer · she/her');
    expect(look.bio).toBe('Builds things.');
    expect(look.localTime).toContain('12:00');
  });

  test('null for what they have not filled in', () => {
    expect(personPeek('Ada', {}, now)).toEqual({
      name: 'Ada',
      title: null,
      bio: null,
      localTime: null,
    });
  });
});

describe('which palette rows have a quick look', () => {
  const sources: WorkspaceSources = {
    workspaceId: 'w1',
    projects: [{ id: 'p1', key: 'REL', name: 'Release', archived: false }],
    channels: [{ id: 'c1', name: 'general' }],
    people: [{ userId: 'u1', name: 'Ada', kind: 'human' }],
    hits: [
      { kind: 'issue', id: 'hit-issue', title: 'REL-4 Fix it', issueId: 'i4' },
      { kind: 'document', id: 'd1', title: 'Plan', issueId: null },
      { kind: 'comment', id: 'm1', title: 'A comment', issueId: 'i4' },
    ],
    query: 'plan',
    currentProjectId: null,
    pageFilesIssues: false,
    recent: [{ id: 'i9', key: 'REL-9', title: 'Older' }],
    go: () => {},
  };
  const { local, found } = workspaceCommands(sources);
  const all = [...local, ...found];
  const byId = (id: string) => all.find((command) => command.id === id);

  test('an issue found by search looks at the issue it names', () => {
    expect(peekOf(byId('issue:hit-issue'))).toEqual({ kind: 'issue', id: 'i4' });
  });

  test('a document found by search looks at the document', () => {
    expect(peekOf(byId('document:d1'))).toEqual({ kind: 'document', id: 'd1' });
  });

  test('a recent issue looks at the issue', () => {
    expect(peekOf(byId('recent:i9'))).toEqual({ kind: 'issue', id: 'i9' });
  });

  test('a person looks at the person', () => {
    expect(peekOf(byId('person:u1'))).toEqual({ kind: 'person', id: 'u1' });
  });

  test('boards, channels, pages and searches have none', () => {
    for (const id of ['board:p1', 'channel:c1', 'page:feed', 'search-all']) {
      expect(peekOf(byId(id))).toBeNull();
    }
  });

  test('no row at all has none', () => {
    expect(peekOf(undefined)).toBeNull();
  });
});

test(`the look needs a screen at least ${PEEK_MIN_WIDTH} pixels wide`, () => {
  expect(PEEK_WIDE_QUERY).toBe('(min-width: 768px)');
});
