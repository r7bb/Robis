import { describe, expect, test } from 'bun:test';
import { introBlocks } from '@robis/web/features/profiles/intro-blocks.ts';

describe('a profile’s intro, read as a README', () => {
  test('headings, a list, and paragraphs, a blank line between', () => {
    expect(
      introBlocks(
        '# Hi, I am Rohit\n\nI build the queues.\nAnd the retries.\n\n## Now\n- Robis\n* Coffee',
      ),
    ).toEqual([
      { kind: 'heading', level: 1, text: 'Hi, I am Rohit' },
      { kind: 'paragraph', text: 'I build the queues.\nAnd the retries.' },
      { kind: 'heading', level: 2, text: 'Now' },
      { kind: 'list', items: ['Robis', 'Coffee'] },
    ]);
  });

  test('a hash without a space, or four of them, is words; closing hashes go', () => {
    expect(introBlocks('#hashtag')).toEqual([{ kind: 'paragraph', text: '#hashtag' }]);
    expect(introBlocks('#### Deep')).toEqual([{ kind: 'paragraph', text: '#### Deep' }]);
    expect(introBlocks('### Small ###')).toEqual([{ kind: 'heading', level: 3, text: 'Small' }]);
  });

  test('a blank line ends a list; a list right after a paragraph is its own block', () => {
    expect(introBlocks('Things:\n- one\n\n- two')).toEqual([
      { kind: 'paragraph', text: 'Things:' },
      { kind: 'list', items: ['one'] },
      { kind: 'list', items: ['two'] },
    ]);
  });

  test('angle brackets stay words: nothing is markup', () => {
    expect(introBlocks('<script>alert(1)</script>')).toEqual([
      { kind: 'paragraph', text: '<script>alert(1)</script>' },
    ]);
  });

  test('nothing written, nothing shown', () => {
    expect(introBlocks('')).toEqual([]);
    expect(introBlocks('\n  \n')).toEqual([]);
  });
});
