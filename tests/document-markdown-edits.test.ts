import { describe, expect, test } from 'bun:test';
import { keyboardInset } from '@robis/web/features/documents/editor/keyboard-inset.ts';
import { roveTo, shortcutText } from '@robis/web/features/documents/editor/toolbar-keys.ts';
import {
  continuation,
  linkAround,
  SLASH_ITEMS,
  type SlashItem,
  setLineKind,
  slashInsertion,
  slashMatches,
  slashQuery,
  toggleTaskLine,
  toggleWrap,
} from '@robis/web/features/documents/markdown-edits.ts';

/** Apply a wrap's edit to `text` with the selection at `from`..`to`, and say what is selected after. */
function wrapIn(text: string, from: number, to: number, mark: string) {
  const edit = toggleWrap(
    {
      before: text.slice(Math.max(0, from - 3), from),
      selected: text.slice(from, to),
      after: text.slice(to, to + 3),
    },
    mark,
  );
  const result = text.slice(0, from + edit.from) + edit.insert + text.slice(from + edit.to);
  return { result, selected: result.slice(from + edit.anchor, from + edit.head) };
}

describe('ticking a checklist item', () => {
  test('flips the box and nothing else on the line', () => {
    expect(toggleTaskLine('- [ ] call Ada')).toBe('- [x] call Ada');
    expect(toggleTaskLine('  * [X] done [ ] here')).toBe('  * [ ] done [ ] here');
  });

  test('is nothing on a line that is not a checklist item', () => {
    for (const line of ['- call Ada', '[ ] loose box', 'words']) {
      expect(toggleTaskLine(line)).toBeNull();
    }
  });
});

describe('turning a line into a list, a heading or a quote', () => {
  test('keeps the words and swaps the marker', () => {
    expect(setLineKind('Buy milk', 'task')).toBe('- [ ] Buy milk');
    expect(setLineKind('- Buy milk', 'ordered')).toBe('1. Buy milk');
    expect(setLineKind('  - [x] Buy milk', 'bullet')).toBe('  - Buy milk');
    expect(setLineKind('## Risks', 'h1')).toBe('# Risks');
    expect(setLineKind('> said', 'h2')).toBe('## said');
  });

  test('the same kind again turns it back into plain words, as a toggle', () => {
    expect(setLineKind('- [ ] Buy milk', 'task')).toBe('Buy milk');
    expect(setLineKind('# Plan', 'h1')).toBe('Plan');
    expect(setLineKind('  1. one', 'ordered')).toBe('  one');
  });
});

describe('Enter at the end of a list item', () => {
  test('carries the list on: the same bullet, the next number, an empty box', () => {
    expect(continuation('- milk')).toEqual({ next: '- ' });
    expect(continuation('  * eggs')).toEqual({ next: '  * ' });
    expect(continuation('9. nine')).toEqual({ next: '10. ' });
    expect(continuation('1) one')).toEqual({ next: '2) ' });
    expect(continuation('- [x] done')).toEqual({ next: '- [ ] ' });
    expect(continuation('> quoted')).toEqual({ next: '> ' });
  });

  test('on an item with no words yet, ends the list, keeping its indent', () => {
    expect(continuation('- ')).toEqual({ end: '' });
    expect(continuation('  - [ ] ')).toEqual({ end: '  ' });
    expect(continuation('> ')).toEqual({ end: '' });
  });

  test('is nothing special on any other line', () => {
    for (const line of ['words', '# Heading', '---', '']) expect(continuation(line)).toBeNull();
  });
});

describe('bold and italic around the selection', () => {
  test('wraps the words and keeps them selected', () => {
    expect(wrapIn('ship today', 5, 10, '**')).toEqual({
      result: 'ship **today**',
      selected: 'today',
    });
    expect(wrapIn('ship today', 5, 10, '*')).toEqual({ result: 'ship *today*', selected: 'today' });
  });

  test('takes the mark off when it is just outside or just inside', () => {
    expect(wrapIn('ship **today**', 7, 12, '**')).toEqual({
      result: 'ship today',
      selected: 'today',
    });
    expect(wrapIn('ship **today**', 5, 14, '**')).toEqual({
      result: 'ship today',
      selected: 'today',
    });
    expect(wrapIn('ship *today*', 6, 11, '*')).toEqual({ result: 'ship today', selected: 'today' });
  });

  test('italic on bold words adds italic rather than eating half the bold', () => {
    expect(wrapIn('**today**', 2, 7, '*').result).toBe('***today***');
  });

  test('a link goes around the words with its address ready to type over', () => {
    const edit = linkAround('the plan');
    expect(edit.insert).toBe('[the plan](https://)');
    expect(edit.insert.slice(edit.anchor, edit.head)).toBe('https://');
    expect(linkAround('')).toEqual({
      from: 0,
      to: 0,
      insert: '[](https://)',
      anchor: 1,
      head: 1,
    });
  });
});

describe('the slash menu', () => {
  const words: Record<SlashItem, string> = {
    h1: 'Heading 1',
    h2: 'Heading 2',
    h3: 'Heading 3',
    bullet: 'Bulleted list',
    ordered: 'Numbered list',
    task: 'Checklist',
    quote: 'Quote',
    divider: 'Divider',
    code: 'Code block',
    issue: 'Link an issue',
  };

  test('opens for a / that starts a line, with what is typed after it', () => {
    expect(slashQuery('/', '')).toBe('');
    expect(slashQuery('/Head', '')).toBe('head');
    expect(slashQuery('/lista', '  ')).toBe('lista');
  });

  test('stays shut mid-line, after a space, or with words after the caret', () => {
    expect(slashQuery('a /', '')).toBeNull();
    expect(slashQuery('/two words', '')).toBeNull();
    expect(slashQuery('/', 'more')).toBeNull();
    expect(slashQuery('https://', '')).toBeNull();
  });

  test('lists the items whose name or words start with what was typed, in order', () => {
    expect(slashMatches('', (item) => words[item])).toEqual(SLASH_ITEMS);
    expect(slashMatches('head', (item) => words[item])).toEqual(['h1', 'h2', 'h3']);
    expect(slashMatches('list', (item) => words[item])).toEqual(['bullet', 'ordered']);
    expect(slashMatches('iss', (item) => words[item])).toEqual(['issue']);
    expect(slashMatches('zzz', (item) => words[item])).toEqual([]);
  });

  test('puts in the marker, with the caret where the words go', () => {
    expect(slashInsertion('task')).toEqual({ text: '- [ ] ', caret: 6 });
    expect(slashInsertion('h2')).toEqual({ text: '## ', caret: 3 });
    const code = slashInsertion('code');
    expect(code.text).toBe('```\n\n```');
    expect(code.text.slice(0, code.caret)).toBe('```\n');
    expect(slashInsertion('divider')).toEqual({ text: '---\n', caret: 4 });
  });
});

describe('the formatting bar', () => {
  test('writes shortcuts the way this keyboard names them', () => {
    expect(shortcutText('⌘', { key: 'B' })).toBe('⌘B');
    expect(shortcutText('⌘', { key: '8', shift: true })).toBe('⇧⌘8');
    expect(shortcutText('Ctrl', { key: 'K' })).toBe('Ctrl+K');
    expect(shortcutText('Ctrl', { key: '9', shift: true })).toBe('Ctrl+Shift+9');
  });

  test('the arrows move along it and wrap; Home and End go to its ends', () => {
    expect(roveTo('ArrowRight', 0, 12)).toBe(1);
    expect(roveTo('ArrowRight', 11, 12)).toBe(0);
    expect(roveTo('ArrowLeft', 0, 12)).toBe(11);
    expect(roveTo('Home', 7, 12)).toBe(0);
    expect(roveTo('End', 2, 12)).toBe(11);
    expect(roveTo('a', 2, 12)).toBeNull();
  });

  test('sits above a phone’s keyboard only when one is really up', () => {
    // A keyboard covering 300 of 844 pixels.
    expect(keyboardInset(844, 544, 0)).toBe(300);
    // The browser's own bar sliding away is not a keyboard.
    expect(keyboardInset(844, 790, 0)).toBe(0);
    // A desktop: the visual viewport is the whole window.
    expect(keyboardInset(900, 900, 0)).toBe(0);
  });
});
