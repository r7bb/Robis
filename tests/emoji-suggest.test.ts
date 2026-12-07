import { describe, expect, test } from 'bun:test';
import {
  activeShortcode,
  closedShortcode,
  emojiNamed,
  insertEmoji,
  matchingEmoji,
} from '@robis/web/lib/emoji/emoji-suggest-model.ts';
import { SHORTCODES } from '@robis/web/lib/emoji/shortcodes.ts';

/** Emoji by short name while writing, as other chat apps have it. */
describe('emoji short names', () => {
  test('a :word at the caret, from two letters', () => {
    expect(activeShortcode('Shipped :ta', 11)).toEqual({ start: 8, query: 'ta' });
    expect(activeShortcode(':Fi', 3)).toEqual({ start: 0, query: 'fi' });
    expect(activeShortcode('(:+1', 4)).toEqual({ start: 1, query: '+1' });
    expect(activeShortcode('Shipped :t', 10)).toBeNull();
  });

  test('times, addresses and ratios are not short names', () => {
    expect(activeShortcode('at 10:30', 8)).toBeNull();
    expect(activeShortcode('see https://robis.me', 12)).toBeNull();
    expect(activeShortcode('ratio 3:1', 9)).toBeNull();
    expect(activeShortcode('a :word then more', 17)).toBeNull();
  });

  test('names that start with the word come first, then names holding it', () => {
    const found = matchingEmoji('fi');
    expect(found[0]).toEqual({ emoji: '🔥', name: 'fire' });
    expect(found.map((choice) => choice.emoji)).toContain('🤞');
    expect(found.length).toBeLessThanOrEqual(6);
    expect(matchingEmoji('zzzz')).toEqual([]);
  });

  test('an emoji is found by any of its names, in any case', () => {
    expect(emojiNamed('tada')).toBe('🎉');
    expect(emojiNamed('PARTY')).toBe('🎉');
    expect(emojiNamed('+1')).toBe('👍');
    expect(emojiNamed('nope')).toBeNull();
  });

  test('choosing one replaces the :word, the caret just after it', () => {
    const text = 'Shipped :ta today';
    expect(insertEmoji(text, { start: 8, query: 'ta' }, '🎉')).toEqual({
      text: 'Shipped 🎉 today',
      caret: 8 + '🎉'.length,
    });
  });

  test('a finished :name: becomes its emoji; an unknown one stays as typed', () => {
    expect(closedShortcode('Done :tada:', 11)).toEqual({ text: 'Done 🎉', caret: 5 + '🎉'.length });
    expect(closedShortcode(':rocket: next', 8)).toEqual({ text: '🚀 next', caret: '🚀'.length });
    expect(closedShortcode('Done :nope:', 11)).toBeNull();
    expect(closedShortcode('at 10:30:', 9)).toBeNull();
  });

  test('every name belongs to one emoji only, and is a name that can be typed', () => {
    const names = SHORTCODES.flatMap(([, ...rest]) => rest);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z0-9_+-]+$/);
  });
});
