import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { THEME_IDS, THEMES } from '@robis/shared';
import { memberNameClass, memberTint } from '@robis/web/lib/member-colour.ts';
import { TINT_CLASSES, TINTS, tintOf } from '@robis/web/lib/tints.ts';

/**
 * A member's colour in chat: the same for the same person every time, the
 * one their initials wear, and readable as a name on either kind of bubble
 * in every theme (WCAG AA, 4.5:1 for small text).
 */

const CSS = readFileSync(join(import.meta.dir, '../frontend/app/globals.css'), 'utf8');

/** The `--name` channels in the first rule that starts with `selector`. */
function valueIn(selector: string, name: string): string {
  const start = CSS.indexOf(selector);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const body = CSS.slice(CSS.indexOf('{', start) + 1, CSS.indexOf('}', start));
  const found = body.match(new RegExp(`--${name}:\\s*([\\d ]+);`));
  expect(found, `${selector} --${name}`).not.toBeNull();
  return found![1]!;
}

const TINT_BLOCKS = {
  dark: ':root {\n  --danger-soft',
  light: ':root[data-scheme="light"],\n[data-paper],\n[data-tints="bright"] {',
} as const;

const OWN_BUBBLE = {
  dark: valueIn(':root,\n[data-on-dark] {\n  --bubble-mine', 'bubble-mine'),
  light: valueIn(':root[data-scheme="light"],\n[data-paper] {\n  --bubble-mine', 'bubble-mine'),
} as const;

function luminance(rgb: string): number {
  const [r, g, b] = rgb.split(' ').map((channel) => {
    const value = Number(channel) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter! + 0.05) / (darker! + 0.05);
}

const AA = 4.5;

describe('memberTint', () => {
  test('gives the same person the same colour every time', () => {
    const id = '3f1c9a7e-0b5d-4c1e-9a7e-3f1c9a7e0b5d';
    expect(memberTint(id)).toBe(memberTint(id));
    expect(memberNameClass(id)).toBe(memberNameClass(id));
  });

  test("is the tint the person's initials wear, so face and name agree", () => {
    for (const id of ['a', 'Mia', '0b5d-4c1e', 'x'.repeat(64)]) {
      expect(memberTint(id)).toBe(tintOf(id));
    }
  });

  test('names are written in a name class from the family', () => {
    const inks = TINTS.map((tint) => TINT_CLASSES[tint].name);
    for (const id of ['Ana', 'Ben', 'Cai', 'Dev']) {
      expect(inks).toContain(memberNameClass(id));
    }
  });

  test('follows a generated picture, whose initials wear its own seed', () => {
    const avatar = { kind: 'generated', seed: 'another-seed' } as const;
    expect(memberTint('someone', avatar)).toBe(tintOf('another-seed'));
  });

  test('spreads a room of people across several colours', () => {
    const ids = Array.from({ length: 24 }, (_, n) => `member-${n}`);
    expect(new Set(ids.map((id) => memberTint(id))).size).toBeGreaterThan(3);
  });
});

describe('chat bubbles are readable in every theme', () => {
  for (const id of THEME_IDS) {
    const theme = THEMES[id];
    const scheme = theme.colorScheme;

    test(`${id}: every name colour clears AA on their bubble and on yours`, () => {
      for (const tint of TINTS) {
        const ink = valueIn(TINT_BLOCKS[scheme], `tint-${tint}-name`);
        expect(
          contrast(ink, theme.tokens.raised),
          `${id} ${tint} on raised`,
        ).toBeGreaterThanOrEqual(AA);
        expect(contrast(ink, OWN_BUBBLE[scheme]), `${id} ${tint} on yours`).toBeGreaterThanOrEqual(
          AA,
        );
      }
    });

    test(`${id}: words, times, ticks and links clear AA on your own bubble`, () => {
      const { content, muted, faint, accentSoft } = theme.tokens;
      for (const [name, colour] of Object.entries({ content, muted, faint, accentSoft })) {
        expect(contrast(colour, OWN_BUBBLE[scheme]), `${id} ${name}`).toBeGreaterThanOrEqual(AA);
      }
    });
  }
});
