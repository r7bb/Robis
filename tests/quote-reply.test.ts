import { describe, expect, test } from 'bun:test';
import { QUOTE_MAX_LENGTH, quoteForReply } from '@robis/web/features/issues/quote-reply.ts';

describe('R quotes what you selected into a comment', () => {
  test('one line, quoted, with a blank line after for the answer', () => {
    expect(quoteForReply('', 'It fails on Safari')).toBe('> It fails on Safari\n\n');
  });

  test('several lines each quoted; a run of empty lines is one quoted gap', () => {
    expect(quoteForReply('', 'First\n\n\n\nSecond\r\nThird  ')).toBe(
      '> First\n>\n> Second\n> Third\n\n',
    );
  });

  test('what was already written stays, above the quote', () => {
    expect(quoteForReply('Thanks!  \n', 'the fix')).toBe('Thanks!\n\n> the fix\n\n');
  });

  test('nothing selected, or only spaces, leaves the box as it was', () => {
    expect(quoteForReply('half a thought', '')).toBe('half a thought');
    expect(quoteForReply('half a thought', '  \n ')).toBe('half a thought');
  });

  test('a long selection is cut, and says so', () => {
    const quoted = quoteForReply('', 'a'.repeat(QUOTE_MAX_LENGTH + 50));
    expect(quoted).toBe(`> ${'a'.repeat(QUOTE_MAX_LENGTH)}…\n\n`);
  });
});
