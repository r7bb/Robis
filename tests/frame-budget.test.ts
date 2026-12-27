import { describe, expect, test } from 'bun:test';
import { ACTIVE_FPS, AMBIENT_FPS, frameDue } from '@robis/web/lib/frame-budget.ts';

/*
 * The landing field and the /start threads draw at most 30 times a second
 * while nothing happens, and 60 while the pointer moves, instead of at the
 * screen's own rate: on a 120 Hz laptop that is a quarter of the drawing,
 * and the battery it would spend.
 */

const NEVER = Number.NEGATIVE_INFINITY;

describe('frameDue', () => {
  test('the first frame is always drawn', () => {
    expect(frameDue(0, NEVER, NEVER)).toBe(true);
  });

  test('at rest, a 120 Hz screen draws one frame in four', () => {
    const step = 1000 / 120;
    let drawnAt = NEVER;
    let drawn = 0;
    for (let i = 0; i < 120; i++) {
      const now = 1000 + i * step;
      if (frameDue(now, drawnAt, NEVER)) {
        drawnAt = now;
        drawn += 1;
      }
    }
    expect(drawn).toBe(AMBIENT_FPS);
  });

  test('a 60 Hz screen at rest draws every other frame, not every third', () => {
    // Frames land a hair early or late; the slack keeps the cadence even.
    let drawnAt = NEVER;
    let drawn = 0;
    for (let i = 0; i < 60; i++) {
      const now = 1000 + i * 16.6 + (i % 2 ? 0.4 : -0.4);
      if (frameDue(now, drawnAt, NEVER)) {
        drawnAt = now;
        drawn += 1;
      }
    }
    expect(drawn).toBe(AMBIENT_FPS);
  });

  test('just after the pointer moved, it draws at the active rate', () => {
    const step = 1000 / 120;
    let drawnAt = NEVER;
    let drawn = 0;
    for (let i = 0; i < 120; i++) {
      const now = 1000 + i * step;
      // The pointer keeps moving the whole second.
      if (frameDue(now, drawnAt, now - 5)) {
        drawnAt = now;
        drawn += 1;
      }
    }
    expect(drawn).toBe(ACTIVE_FPS);
  });

  test('a second and a half after the pointer stopped, it is back at rest', () => {
    expect(frameDue(5000, 5000 - 20, 5000 - 100)).toBe(true);
    expect(frameDue(5000, 5000 - 20, 5000 - 2000)).toBe(false);
  });
});
