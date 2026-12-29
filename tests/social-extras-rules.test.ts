import { describe, expect, test } from 'bun:test';
import { SOCIAL_EXTRAS, socialExtrasForMode, socialExtrasOn } from '@robis/shared';

/**
 * The Social extras pack's rules (X6), as the server and the web app share
 * them: what it holds, what a stored value means, and its default when a
 * mode for a course or an organization is turned on.
 */

describe('the Social extras pack', () => {
  test('holds stories, the picture a day, its memes and Different shots', () => {
    expect([...SOCIAL_EXTRAS]).toEqual(['stories', 'pictures', 'memes', 'shots']);
  });

  test('only a stored false is off: an older workspace’s null reads as before', () => {
    expect(socialExtrasOn(false)).toBe(false);
    expect(socialExtrasOn(true)).toBe(true);
    expect(socialExtrasOn(null)).toBe(true);
    expect(socialExtrasOn(undefined)).toBe(true);
  });

  test('a mode for a course or an organization turns off a pack nobody chose, and keeps a choice', () => {
    expect(socialExtrasForMode(null)).toBe(false);
    expect(socialExtrasForMode(true)).toBe(true);
    expect(socialExtrasForMode(false)).toBe(false);
  });
});
