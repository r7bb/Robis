import { describe, expect, test } from 'bun:test';
import { commentsShown } from '@robis/web/features/documents/comments-shown.ts';
import { echoesTitle, editorLines, lineText } from '@robis/web/features/documents/editor-lines.ts';
import {
  HEADING_WORDS,
  RULE_COLOUR,
  SAME_LAYOUT,
} from '@robis/web/features/documents/editor-styles.ts';
import { outlineOf } from '@robis/web/features/documents/outline.ts';

/** Classes that would move a letter: weight, size, spacing, padding, margin, borders. */
const MOVES_LETTERS =
  /(^|\s)(font-(?!\[inherit\])|text-(xs|sm|base|lg|xl|\d|\[\d)|tracking-|leading-|p[xytrbl]?-|m[xytrbl]?-|border(-|\s|$)|italic|uppercase)/;

/** How each line of a document reads in its editor, drawn behind the text box. */
describe('document editor lines', () => {
  test('a line starting with # reads as a heading while it is typed', () => {
    // Arrange
    const typing = ['# L', '# Launch plan', '## Risks', '### Detail', '#### Deeper'];

    // Act
    const lines = typing.map((line) => editorLines(line, null)[0]);

    // Assert
    expect(lines).toEqual([
      { kind: 'heading', level: 1, marks: '# ', words: 'L' },
      { kind: 'heading', level: 1, marks: '# ', words: 'Launch plan' },
      { kind: 'heading', level: 2, marks: '## ', words: 'Risks' },
      { kind: 'heading', level: 3, marks: '### ', words: 'Detail' },
      { kind: 'heading', level: 3, marks: '#### ', words: 'Deeper' },
    ]);
  });

  test('a # with no space or no words after it stays plain text', () => {
    for (const line of ['#', '# ', '#tag', '#  ', 'Not # a heading']) {
      expect(editorLines(line, null)).toEqual([{ kind: 'text', text: line }]);
    }
  });

  test('lines inside a fenced code block are code, not headings', () => {
    const text = ['```', '# a comment', '```', '# Real'].join('\n');
    expect(editorLines(text, null).map((line) => line.kind)).toEqual([
      'text',
      'text',
      'text',
      'heading',
    ]);
  });

  test('the lines add up to the stored text exactly, so the layers line up letter for letter', () => {
    // Arrange
    const text = 'Launch plan\n\n# Plan\n\twith a tab\n## Risks  \n\n```\n# code\n```\n';

    // Act
    const rebuilt = editorLines(text, 'Launch plan').map(lineText).join('\n');

    // Assert
    expect(rebuilt).toBe(text);
  });

  test('every heading the contents lists reads as a heading in the editor', () => {
    const text = '# Plan\nFirst steps\n## Risks\nWhat could go wrong\n### Detail';
    const headed = editorLines(text, null).filter((line) => line.kind === 'heading');
    expect(headed.map((line) => line.kind === 'heading' && line.words)).toEqual(
      outlineOf(text).map((heading) => heading.title),
    );
  });
});

describe('a first line that repeats the title', () => {
  test('reads quietly, with or without # marks, in any case', () => {
    expect(editorLines('Launch plan\n\nWhat ships', 'Launch plan')[0]).toEqual({
      kind: 'echo',
      text: 'Launch plan',
    });
    expect(editorLines('# launch PLAN', 'Launch plan')[0]?.kind).toBe('echo');
  });

  test('only on the first line, and only when it says nothing else', () => {
    expect(editorLines('Intro\nLaunch plan', 'Launch plan')[1]?.kind).toBe('text');
    expect(editorLines('Launch plan for May', 'Launch plan')[0]?.kind).toBe('text');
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

describe('the editor’s layers', () => {
  test('heading styles change how a line looks, never where its letters sit', () => {
    for (const classes of [...Object.values(HEADING_WORDS), ...Object.values(RULE_COLOUR)]) {
      // The margin rule is drawn absolutely, outside the flow: only its own box may be sized.
      const inFlow = classes
        .split(/\s+/)
        .filter((name) => !name.startsWith('before:'))
        .join(' ');
      expect({ classes: inFlow, moves: MOVES_LETTERS.test(inFlow) }).toEqual({
        classes: inFlow,
        moves: false,
      });
    }
  });

  test('both layers share one layout that wraps as a text box does', () => {
    for (const rule of ['whitespace-pre-wrap', 'break-words', 'leading-7', 'text-base', 'p-4']) {
      expect(SAME_LAYOUT.split(' ')).toContain(rule);
    }
  });
});
