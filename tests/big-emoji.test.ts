import { describe, expect, test } from 'bun:test';
import { BIG_EMOJI_MAX, isBigEmoji, messageWordsLook } from '@robis/web/features/chat/big-emoji.ts';

/** A message of a few emoji and nothing else is shown larger, as WhatsApp and Slack have it. */

describe('a message of emoji alone', () => {
  test('one emoji is shown large', () => {
    expect(isBigEmoji('👍')).toBe(true);
  });

  test('up to the most, with spaces between or around them', () => {
    expect(isBigEmoji('🎉🎉')).toBe(true);
    expect(isBigEmoji(' 🎉 🚀 🙌 ')).toBe(true);
    expect(isBigEmoji('🎉'.repeat(BIG_EMOJI_MAX))).toBe(true);
  });

  test('more than the most stays at the size of words', () => {
    expect(isBigEmoji('🎉'.repeat(BIG_EMOJI_MAX + 1))).toBe(false);
  });

  test('an emoji of several code points counts once', () => {
    // A family joined by zero-width joiners, a skin tone, a flag and a keycap.
    expect(isBigEmoji('👨‍👩‍👧‍👦')).toBe(true);
    expect(isBigEmoji('👍🏽👍🏽👍🏽')).toBe(true);
    expect(isBigEmoji('🇬🇧')).toBe(true);
    expect(isBigEmoji('1️⃣')).toBe(true);
  });

  test('a heart written with its emoji mark is an emoji', () => {
    expect(isBigEmoji('❤️')).toBe(true);
  });

  test('any words, digits or marks keep the usual size', () => {
    expect(isBigEmoji('ok 👍')).toBe(false);
    expect(isBigEmoji('👍!')).toBe(false);
    expect(isBigEmoji('1')).toBe(false);
    expect(isBigEmoji('#')).toBe(false);
    expect(isBigEmoji(':)')).toBe(false);
  });

  test('symbols drawn as text, not as emoji, keep the usual size', () => {
    expect(isBigEmoji('©')).toBe(false);
    expect(isBigEmoji('™')).toBe(false);
  });

  test('an empty message is not an emoji', () => {
    expect(isBigEmoji('')).toBe(false);
    expect(isBigEmoji('   \n ')).toBe(false);
  });
});

describe('how a message’s words look', () => {
  test('emoji alone are large', () => {
    expect(messageWordsLook('🙌')).toContain('text-3xl');
    expect(messageWordsLook('🙌')).not.toContain('text-sm');
  });

  test('words are at the usual size', () => {
    expect(messageWordsLook('Shipped 🙌')).toContain('text-sm');
    expect(messageWordsLook('Shipped 🙌')).not.toContain('text-3xl');
  });

  test('both keep the author’s line breaks and wrap long words', () => {
    for (const body of ['🙌', 'Shipped']) {
      expect(messageWordsLook(body)).toContain('whitespace-pre-wrap');
      expect(messageWordsLook(body)).toContain('break-words');
    }
  });
});
