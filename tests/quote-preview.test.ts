import { describe, expect, test } from 'bun:test';
import { quotePreview } from '@robis/web/lib/quote-preview.ts';

describe('the opening of something written, quoted to say what is being deleted', () => {
  test('short words whole, on one line, in curly quotes', () => {
    expect(quotePreview('  Ship it\n  today ')).toBe('“Ship it today”');
  });

  test('long words cut at sixty letters with an ellipsis', () => {
    expect(quotePreview('x'.repeat(80))).toBe(`“${'x'.repeat(60)}…”`);
  });
});
