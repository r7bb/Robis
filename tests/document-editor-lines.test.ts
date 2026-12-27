import { describe, expect, test } from 'bun:test';
import { commentsShown } from '@robis/web/features/documents/comments-shown.ts';
import {
  codeStateAt,
  echoesTitle,
  editorLines,
  fenceLineNumbers,
  shapeOf,
} from '@robis/web/features/documents/editor-lines.ts';
import { outlineOf } from '@robis/web/features/documents/outline.ts';

const kinds = (text: string, title: string | null = null) =>
  editorLines(text, title).map((line) => line.shape.kind);

/** What each line of a document is, as the editor draws it and the read-only views lay it out. */
describe('document editor lines', () => {
  test('a line starting with # reads as a heading while it is typed', () => {
    // Arrange
    const typing = ['# L', '# Launch plan', '## Risks', '### Detail', '#### Deeper'];

    // Act
    const shapes = typing.map((line) => shapeOf(line));

    // Assert
    expect(shapes).toEqual([
      { kind: 'heading', level: 1, contentFrom: 2 },
      { kind: 'heading', level: 1, contentFrom: 2 },
      { kind: 'heading', level: 2, contentFrom: 3 },
      { kind: 'heading', level: 3, contentFrom: 4 },
      { kind: 'heading', level: 3, contentFrom: 5 },
    ]);
  });

  test('a # with no space or no words after it stays plain text', () => {
    for (const line of ['#', '#tag', '#  ', 'Not # a heading']) {
      expect(shapeOf(line).kind).toBe('text');
    }
  });

  test('lists, checklists, quotes and dividers are told apart', () => {
    expect(shapeOf('- milk')).toEqual({ kind: 'bullet', indent: 0, contentFrom: 2 });
    expect(shapeOf('  * eggs')).toEqual({ kind: 'bullet', indent: 2, contentFrom: 4 });
    expect(shapeOf('3) third')).toEqual({
      kind: 'ordered',
      indent: 0,
      number: 3,
      delimiter: ')',
      contentFrom: 3,
    });
    expect(shapeOf('- [ ] call Ada')).toEqual({
      kind: 'task',
      indent: 0,
      checked: false,
      boxFrom: 2,
      contentFrom: 6,
    });
    expect(shapeOf('  - [X] done')).toMatchObject({ kind: 'task', checked: true, boxFrom: 4 });
    expect(shapeOf('> quoted')).toEqual({ kind: 'quote', contentFrom: 2 });
    for (const rule of ['---', '***', '_ _ _', '- - -']) expect(shapeOf(rule).kind).toBe('rule');
  });

  test('words that only look like markers stay words', () => {
    for (const line of ['-5 degrees', '*emphasis* first', '--dry-run', '2026 was long']) {
      expect(shapeOf(line).kind).toBe('text');
    }
    expect(shapeOf('   ').kind).toBe('blank');
  });

  test('lines inside a fenced code block are code, not headings or lists', () => {
    const text = ['```', '# a comment', '- not a list', '```', '# Real'].join('\n');
    expect(kinds(text)).toEqual(['fence', 'code', 'code', 'fence', 'heading']);
  });

  test('the lines add up to the stored text exactly', () => {
    const text = 'Launch plan\n\n# Plan\n\twith a tab\n## Risks  \n\n```\n# code\n```\n';
    expect(
      editorLines(text, 'Launch plan')
        .map((line) => line.text)
        .join('\n'),
    ).toBe(text);
  });

  test('every heading the contents lists reads as a heading in the editor', () => {
    const text = '# Plan\nFirst steps\n## Risks\nWhat could go wrong\n### Detail';
    const headed = editorLines(text, null).flatMap((line) =>
      line.shape.kind === 'heading' ? [line.text.slice(line.shape.contentFrom)] : [],
    );
    expect(headed).toEqual(outlineOf(text).map((heading) => heading.title));
  });

  test('fence numbers say whether a line is code without reading the lines above again', () => {
    // Arrange
    const lines = ['intro', '```', 'code', '```', 'after', '~~~', 'open to the end'];

    // Act
    const fences = fenceLineNumbers(lines);

    // Assert
    expect(fences).toEqual([2, 4, 6]);
    expect([1, 2, 3, 4, 5, 6, 7].map((number) => codeStateAt(fences, number))).toEqual([
      null,
      'fence',
      'code',
      'fence',
      null,
      'fence',
      'code',
    ]);
    // The same answer as reading every line from the top.
    expect(lines.map((_, index) => codeStateAt(fences, index + 1) ?? 'other')).toEqual(
      kinds(lines.join('\n')).map((kind) => (kind === 'fence' || kind === 'code' ? kind : 'other')),
    );
  });
});

describe('a first line that repeats the title', () => {
  test('reads quietly, with or without # marks, in any case', () => {
    expect(editorLines('Launch plan\n\nWhat ships', 'Launch plan')[0]?.shape.kind).toBe('echo');
    expect(editorLines('# launch PLAN', 'Launch plan')[0]?.shape.kind).toBe('echo');
  });

  test('only on the first line, and only when it says nothing else', () => {
    expect(editorLines('Intro\nLaunch plan', 'Launch plan')[1]?.shape.kind).toBe('text');
    expect(editorLines('Launch plan for May', 'Launch plan')[0]?.shape.kind).toBe('text');
    expect(echoesTitle('', 'Launch plan')).toBe(false);
    expect(echoesTitle('Launch plan', null)).toBe(false);
  });
});

describe('document comments shown', () => {
  test('shown unless hidden on this device', () => {
    expect(commentsShown(null, '')).toBe(true);
    expect(commentsShown('hidden', '')).toBe(false);
  });

  test('a link to one comment always shows them', () => {
    expect(commentsShown('hidden', '#doc-comment-123')).toBe(true);
  });
});
