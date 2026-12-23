import { describe, expect, test } from 'bun:test';
import { THEME_IDS, THEMES } from '@robis/shared';
import { hexOfChannels } from '@robis/web/lib/theme.ts';

describe('the browser bar colour of a theme', () => {
  test("a token's channels become a hex colour", () => {
    expect(hexOfChannels('15 15 17')).toBe('#0f0f11');
    expect(hexOfChannels(' 255  255 255 ')).toBe('#ffffff');
  });

  test('channels out of range are held to 0..255', () => {
    expect(hexOfChannels('300 -4 0')).toBe('#ff0000');
  });

  test('every theme surface makes a full hex colour', () => {
    for (const id of THEME_IDS) {
      expect(hexOfChannels(THEMES[id].tokens.surface)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
