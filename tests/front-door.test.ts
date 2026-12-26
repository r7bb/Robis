import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOORS, ringOpacity, ringRadii } from '@robis/web/components/front-door/doors.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

const GLOBALS = readFileSync(join(import.meta.dir, '../frontend/app/globals.css'), 'utf8');
const FRONT_DOOR = readFileSync(
  join(import.meta.dir, '../frontend/components/front-door/front-door.css'),
  'utf8',
);

/** The custom properties inside the first rule that starts at `selector`. */
function block(css: string, selector: string): Map<string, string> {
  const start = css.indexOf(selector);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return new Map(
    [...css.slice(open + 1, close).matchAll(/--([a-z-]+):\s*([\d ]+);/g)].map((match) => [
      match[1]!,
      match[2]!,
    ]),
  );
}

function luminance(rgb: string): number {
  const [r, g, b] = rgb.split(' ').map((part) => {
    const channel = Number(part) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const MIDNIGHT = block(GLOBALS, ':root {\n  color-scheme: dark;');
const PAPER = block(GLOBALS, '[data-paper] {');
const DARK_DOOR = block(FRONT_DOOR, '[data-paper][data-front-door] {');
const LIGHT_EDGE = block(FRONT_DOOR, '[data-front-door] {').get('field-edge')!;

describe('the front door in dark', () => {
  test("undoes every Paper value with the default dark theme's own", () => {
    expect(PAPER.size).toBeGreaterThan(0);
    for (const name of PAPER.keys()) {
      expect(DARK_DOOR.get(name), name).toBe(MIDNIGHT.get(name)!);
    }
  });

  test('keeps red words light on the dark page', () => {
    expect(DARK_DOOR.get('danger-soft')).toBe('248 113 113');
  });
});

describe('the edge of a field', () => {
  test('clears 3:1 against the page and the field in Paper', () => {
    expect(contrast(LIGHT_EDGE, PAPER.get('surface')!)).toBeGreaterThanOrEqual(3);
    expect(contrast(LIGHT_EDGE, PAPER.get('raised')!)).toBeGreaterThanOrEqual(3);
  });

  test('clears 3:1 against the page and the field in dark', () => {
    const edge = DARK_DOOR.get('field-edge')!;
    expect(contrast(edge, DARK_DOOR.get('surface')!)).toBeGreaterThanOrEqual(3);
    expect(contrast(edge, DARK_DOOR.get('raised')!)).toBeGreaterThanOrEqual(3);
  });
});

/** The en and em dash, written as escapes so this file holds neither. */
const DASHES = /[\u2013\u2014]|--/;

describe.each([
  ['English', en],
  ['Spanish', es],
])('the panel lines in %s', (_, messages) => {
  const lines = Object.values(DOORS).map((door) => messages[door.line]);

  test('every page says something of its own', () => {
    expect(new Set(lines).size).toBe(lines.length);
  });

  test('each is one plain sentence with no dashes', () => {
    for (const line of lines) {
      expect(line, line).toMatch(/^[A-Z].*\.$/);
      expect(line, line).not.toMatch(DASHES);
      expect(line.length, line).toBeLessThanOrEqual(70);
    }
  });

  test('none promises what software cannot', () => {
    for (const line of lines) {
      expect(line, line).not.toMatch(
        /secure|safe|guarantee|compliant|certified|never lose|segur|garantiz|certificad/i,
      );
    }
  });
});

describe('the rings', () => {
  test('centre inside the panel', () => {
    for (const [name, door] of Object.entries(DOORS)) {
      expect(door.centre.x, name).toBeGreaterThanOrEqual(0);
      expect(door.centre.x, name).toBeLessThanOrEqual(100);
      expect(door.centre.y, name).toBeGreaterThanOrEqual(0);
      expect(door.centre.y, name).toBeLessThanOrEqual(100);
    }
  });

  test('reach past the far corner, whatever the centre', () => {
    for (const [name, door] of Object.entries(DOORS)) {
      const radii = ringRadii(door);
      const farX = Math.max(door.centre.x, 100 - door.centre.x);
      const farY = Math.max(door.centre.y, 100 - door.centre.y);
      expect(radii.at(-1)!, name).toBeGreaterThanOrEqual(Math.hypot(farX, farY) - door.spacing);
    }
  });

  test('fade from the centre out', () => {
    const count = 12;
    const opacities = Array.from({ length: count }, (_, index) => ringOpacity(index, count));
    expect(opacities[0]).toBe(0.6);
    expect(opacities.at(-1)).toBe(0.1);
    for (let index = 1; index < count; index++) {
      expect(opacities[index]!).toBeLessThan(opacities[index - 1]!);
    }
    expect(ringOpacity(0, 1)).toBe(0.6);
  });
});
