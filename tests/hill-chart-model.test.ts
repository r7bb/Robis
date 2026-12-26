import { describe, expect, test } from 'bun:test';
import {
  HILL_MAX,
  HILL_MIN,
  HILL_TOP,
  type HillBox,
  hillHeight,
  hillPath,
  hillPhase,
  hillPoint,
  movedSince,
  positionAt,
  type ServerEvent,
  snapPosition,
  steppedPosition,
} from '@robis/shared';
import { changeLine, phaseKey, showsGhost } from '@robis/web/features/hill/hill-words.ts';
import { concernsBoard, staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Hill charts without a database or a browser: the curve a dot follows,
 * where a drag or a key puts it, and how it moved since last week.
 */

const BOX: HillBox = { width: 200, height: 100, padX: 0, padY: 0 };

describe('the hill’s curve', () => {
  test('is flat at both feet and highest at the top, the same both sides', () => {
    expect(hillHeight(HILL_MIN)).toBe(0);
    expect(hillHeight(HILL_MAX)).toBeCloseTo(0, 10);
    expect(hillHeight(HILL_TOP)).toBe(1);
    expect(hillHeight(25)).toBeCloseTo(0.5, 10);
    expect(hillHeight(20)).toBeCloseTo(hillHeight(80), 10);
    expect(hillHeight(10)).toBeLessThan(hillHeight(30));
  });

  test('a place is drawn across the box from left to right, y growing down', () => {
    expect(hillPoint(0, BOX)).toEqual({ x: 0, y: 100 });
    expect(hillPoint(50, BOX)).toEqual({ x: 100, y: 0 });
    expect(hillPoint(100, BOX)).toEqual({ x: 200, y: 100 });
    expect(hillPoint(25, BOX)).toEqual({ x: 50, y: 50 });
  });

  test('padding keeps the hill inside the box', () => {
    const padded: HillBox = { width: 200, height: 100, padX: 10, padY: 20 };
    expect(hillPoint(0, padded)).toEqual({ x: 10, y: 80 });
    expect(hillPoint(50, padded)).toEqual({ x: 100, y: 20 });
    expect(hillPoint(100, padded)).toEqual({ x: 190, y: 80 });
  });

  test('the outline runs foot to foot in the pieces asked for', () => {
    const path = hillPath(BOX, 4);
    expect(path).toBe('M0 100 L50 50 L100 0 L150 50 L200 100');
  });
});

describe('placing a dot', () => {
  test('a place is made whole and kept between the feet', () => {
    expect(snapPosition(42.4)).toBe(42);
    expect(snapPosition(42.5)).toBe(43);
    expect(snapPosition(-8)).toBe(0);
    expect(snapPosition(140)).toBe(100);
    expect(snapPosition(Number.NaN)).toBe(0);
  });

  test('a pointer across the drawing gives the place under it, whatever its height', () => {
    const padded: HillBox = { width: 240, height: 100, padX: 20, padY: 10 };
    expect(positionAt(20, padded)).toBe(0);
    expect(positionAt(120, padded)).toBe(50);
    expect(positionAt(220, padded)).toBe(100);
    // Past either end, it stays at that end.
    expect(positionAt(-50, padded)).toBe(0);
    expect(positionAt(400, padded)).toBe(100);
    expect(positionAt(10, { width: 20, height: 10, padX: 10, padY: 0 })).toBe(0);
  });

  test('arrow keys move a step of 5, Page keys 25, Home and End to the feet', () => {
    expect(steppedPosition(40, 'ArrowRight')).toBe(45);
    expect(steppedPosition(40, 'ArrowUp')).toBe(45);
    expect(steppedPosition(40, 'ArrowLeft')).toBe(35);
    expect(steppedPosition(40, 'ArrowDown')).toBe(35);
    expect(steppedPosition(40, 'PageUp')).toBe(65);
    expect(steppedPosition(40, 'PageDown')).toBe(15);
    expect(steppedPosition(40, 'Home')).toBe(0);
    expect(steppedPosition(40, 'End')).toBe(100);
    // Never past either foot.
    expect(steppedPosition(98, 'ArrowRight')).toBe(100);
    expect(steppedPosition(3, 'ArrowLeft')).toBe(0);
    // Any other key is the page's.
    expect(steppedPosition(40, 'Enter')).toBeNull();
    expect(steppedPosition(40, 'a')).toBeNull();
  });

  test('uphill is below the top; from the top on it is downhill', () => {
    expect(hillPhase(0)).toBe('uphill');
    expect(hillPhase(49)).toBe('uphill');
    expect(hillPhase(50)).toBe('downhill');
    expect(hillPhase(100)).toBe('downhill');
    expect(phaseKey(30)).toBe('hill.uphill');
    expect(phaseKey(70)).toBe('hill.downhill');
  });
});

describe('moved since last week', () => {
  test('placed for the first time, moved on, moved back, or still', () => {
    expect(movedSince(null, 30)).toEqual({ kind: 'new' });
    expect(movedSince(20, 45)).toEqual({ kind: 'forward', by: 25 });
    expect(movedSince(70, 55)).toEqual({ kind: 'back', by: 15 });
    expect(movedSince(40, 40)).toEqual({ kind: 'still' });
    // Never placed, it has not moved.
    expect(movedSince(null, null)).toEqual({ kind: 'still' });
  });

  test('says it in a sentence, and rings the old place only when it moved', () => {
    expect(changeLine(20, 45)).toEqual({ key: 'hill.forward', by: 25 });
    expect(changeLine(70, 55)).toEqual({ key: 'hill.back', by: 15 });
    expect(changeLine(null, 10)).toEqual({ key: 'hill.new', by: 0 });
    expect(changeLine(40, 40)).toBeNull();
    expect(showsGhost(20, 45)).toBe(true);
    expect(showsGhost(null, 45)).toBe(false);
    expect(showsGhost(45, 45)).toBe(false);
  });
});

describe('a dot moved, live', () => {
  const moved: ServerEvent = {
    type: 'hill.changed',
    workspaceId: 'w1',
    projectId: 'p1',
    actorId: 'u1',
  };

  test('refreshes that board’s hill alone and pulls no cards', () => {
    expect(staleKeys(moved)).toEqual([['hill', 'w1', 'p1']]);
    expect(concernsBoard(moved, 'p1')).toBe(false);
  });
});
