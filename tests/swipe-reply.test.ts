import { describe, expect, test } from 'bun:test';
import {
  PULL_MAX_PX,
  pullFor,
  REPLY_PX,
  swipeReplies,
} from '@robis/web/features/chat/swipe-reply.ts';

/*
 * A chat message swiped left with a finger answers it, as Telegram has it
 * (right is taken: it swipes the chat away). The row follows the finger,
 * slowing past the point that counts, and let go there, it replies.
 */

describe('swipe a message to reply', () => {
  test('far enough to the left replies; short of it springs back', () => {
    expect(swipeReplies(REPLY_PX)).toBe(true);
    expect(swipeReplies(REPLY_PX + 40)).toBe(true);
    expect(swipeReplies(REPLY_PX - 1)).toBe(false);
    expect(swipeReplies(0)).toBe(false);
    expect(swipeReplies(-80)).toBe(false);
  });

  test('the row follows the finger, then slows, and never past its limit', () => {
    expect(pullFor(0)).toBe(0);
    expect(pullFor(-30)).toBe(0);
    expect(pullFor(REPLY_PX / 2)).toBe(REPLY_PX / 2);
    expect(pullFor(REPLY_PX)).toBe(REPLY_PX);
    const past = pullFor(REPLY_PX + 60);
    expect(past).toBeGreaterThan(REPLY_PX);
    expect(past).toBeLessThan(REPLY_PX + 60);
    expect(pullFor(5000)).toBe(PULL_MAX_PX);
  });
});
