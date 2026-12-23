import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Box,
  CELL,
  DRIFT_GROUPS,
  MARK_KINDS,
  MARK_SIZE,
  MAX_MARKS,
  type Mark,
  markField,
  relativeTo,
} from '@robis/web/features/landing/mark-field-model.ts';

/**
 * The faint field of the app's own small marks behind "Everything around
 * the work" (`mark-field.tsx`). Where the marks fall is checked here, with
 * the style's gates read as text; how it looks is checked in a browser.
 */

const LANDING = join(import.meta.dir, '../frontend/features/landing');
const read = (path: string) => readFileSync(join(LANDING, path), 'utf8');

const WIDE = { width: 1400, height: 1300, quiet: [] as Box[] };

const boxOf = (mark: Mark): Box => ({
  left: mark.x - MARK_SIZE / 2,
  top: mark.y - MARK_SIZE / 2,
  right: mark.x + MARK_SIZE / 2,
  bottom: mark.y + MARK_SIZE / 2,
});

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('where the marks fall', () => {
  test('each sits in the middle of a square of four dots, never on a dot', () => {
    // Arrange: the dots are at every multiple of the cell (`[data-dots]` in hero.css).
    const marks = markField(WIDE);

    // Assert
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      expect((mark.x - CELL / 2) % CELL).toBe(0);
      expect((mark.y - CELL / 2) % CELL).toBe(0);
    }
  });

  test('is the same every time for the same size, so a resize back looks the same', () => {
    expect(markField(WIDE)).toEqual(markField(WIDE));
  });

  test('stays wholly inside the field', () => {
    for (const mark of markField(WIDE)) {
      const box = boxOf(mark);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(WIDE.width);
      expect(box.bottom).toBeLessThanOrEqual(WIDE.height);
    }
  });

  test('keeps clear of the quiet places, such as the heading and the tiles', () => {
    // Arrange
    const heading: Box = { left: 40, top: 140, right: 1300, bottom: 220 };
    const tile: Box = { left: 40, top: 300, right: 800, bottom: 900 };

    // Act
    const marks = markField({ ...WIDE, quiet: [heading, tile] });

    // Assert
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      expect(overlaps(boxOf(mark), heading)).toBe(false);
      expect(overlaps(boxOf(mark), tile)).toBe(false);
    }
  });

  test('is sparse: no two marks touch side by side or one above the other', () => {
    const marks = markField(WIDE);
    const taken = new Set(marks.map((mark) => `${mark.x},${mark.y}`));
    for (const mark of marks) {
      expect(taken.has(`${mark.x + CELL},${mark.y}`)).toBe(false);
      expect(taken.has(`${mark.x},${mark.y + CELL}`)).toBe(false);
    }
    const cells = Math.floor(WIDE.width / CELL) * Math.floor(WIDE.height / CELL);
    expect(marks.length / cells).toBeLessThan(0.12);
  });

  test('uses every kind of mark, with lime on only a few', () => {
    const marks = markField(WIDE);
    for (const kind of MARK_KINDS) {
      expect(marks.some((mark) => mark.kind === kind)).toBe(true);
    }
    const lime = marks.filter((mark) => mark.lime).length;
    expect(lime).toBeGreaterThan(0);
    expect(lime / marks.length).toBeLessThan(0.3);
  });

  test('puts every mark in one of the drifting groups', () => {
    const groups = new Set(markField(WIDE).map((mark) => mark.group));
    expect(groups.size).toBe(DRIFT_GROUPS);
    for (const group of groups) {
      expect(Number.isInteger(group)).toBe(true);
      expect(group).toBeGreaterThanOrEqual(0);
      expect(group).toBeLessThan(DRIFT_GROUPS);
    }
  });

  test('never draws more than the cap, however large the screen', () => {
    expect(markField({ width: 8000, height: 8000, quiet: [] }).length).toBeLessThanOrEqual(
      MAX_MARKS,
    );
  });

  test('draws nothing on a field with no room', () => {
    expect(markField({ width: 0, height: 0, quiet: [] })).toEqual([]);
    expect(markField({ width: 10, height: 600, quiet: [] })).toEqual([]);
    expect(markField({ width: Number.NaN, height: 600, quiet: [] })).toEqual([]);
  });
});

describe('relativeTo', () => {
  test('measures a box from the top left corner of the field, in whole pixels', () => {
    const field = { left: 100.2, top: -400, right: 1500, bottom: 900 };
    const heading = { left: 140, top: -260.4, right: 1300.6, bottom: -190 };
    expect(relativeTo(field, heading)).toEqual({ left: 40, top: 140, right: 1200, bottom: 210 });
  });
});

describe('how it moves', () => {
  const style = read('mark-field.css');
  const field = read('mark-field.tsx');

  test('drifts only where motion is wanted', () => {
    const gate = style.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(gate).toBeGreaterThan(-1);
    expect(style.indexOf('animation:')).toBeGreaterThan(gate);
  });

  test('rests while off screen and stops when the visitor pauses motion', () => {
    expect(style).toContain('[data-mark-field]:not([data-live])');
    expect(style).toContain('animation-play-state: paused');
    const at = style.indexOf('[data-landing][data-motion-paused] [data-mark-group]');
    expect(at).toBeGreaterThan(-1);
    expect(style.slice(at, style.indexOf('}', at))).toContain('animation: none');
  });

  test('moves only by transform and opacity', () => {
    const frames = style.slice(style.indexOf('@keyframes'));
    const props = [...frames.matchAll(/^\s+([a-z-]+):/gm)].map((match) => match[1] ?? '');
    expect(props.length).toBeGreaterThan(0);
    for (const prop of props) expect(['translate', 'opacity']).toContain(prop);
  });

  test('is a picture only: hidden from readers and never in the way of a click', () => {
    expect(field).toContain('aria-hidden="true"');
    expect(field).toContain('pointer-events-none');
  });

  test('watches whether it is on screen, so nothing runs out of sight', () => {
    expect(field).toContain('useOnScreen');
    expect(field).toContain('data-live=');
  });
});
