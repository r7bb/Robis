import { describe, expect, test } from 'bun:test';
import { currentHeading, outlineOf } from '@robis/web/features/documents/outline.ts';

/** A document's contents, from its Markdown-style headings. */
describe('document outline', () => {
  const doc = [
    '# Launch plan',
    'Intro words',
    '',
    '## Risks',
    'Some risk',
    '### Detail',
    '#### Too deep',
    'End',
  ].join('\n');

  test('headings to three levels, each with where its line starts', () => {
    expect(outlineOf(doc)).toEqual([
      { level: 1, title: 'Launch plan', offset: 0 },
      { level: 2, title: 'Risks', offset: doc.indexOf('## Risks') },
      { level: 3, title: 'Detail', offset: doc.indexOf('### Detail') },
    ]);
  });

  test('a hash with no space, a bare hash, or closing hashes', () => {
    expect(outlineOf('#hashtag\n#\n## Done ##')).toEqual([{ level: 2, title: 'Done', offset: 11 }]);
  });

  test('inside a fenced code block, a hash is code', () => {
    const text = ['# Real', '```', '# comment in code', '```', '## Also real'].join('\n');
    expect(outlineOf(text).map((h) => h.title)).toEqual(['Real', 'Also real']);
  });

  test('no headings, no outline', () => {
    expect(outlineOf('Just words\nand more')).toEqual([]);
    expect(outlineOf('')).toEqual([]);
  });

  test('the section the caret is in', () => {
    const headings = outlineOf(doc);
    expect(currentHeading(headings, 0)).toBe(0);
    expect(currentHeading(headings, doc.indexOf('Some risk'))).toBe(1);
    expect(currentHeading(headings, doc.length)).toBe(2);
    expect(currentHeading(outlineOf('Intro\n# Later'), 2)).toBe(-1);
  });
});
