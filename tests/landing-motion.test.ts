import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MOTION_KEY,
  motionPausedNow,
  motionRuns,
  pausedFrom,
  saveMotionPaused,
} from '@robis/web/features/landing/landing-motion.ts';

/**
 * The landing's one way to stop what moves by itself (`motion-toggle.tsx`,
 * `landing-motion.ts`). The choice and how it is kept are checked here,
 * with the style's gates and the parts that read it checked as text; how it
 * looks and that the animations hold are checked in a browser.
 */

const FRONTEND = join(import.meta.dir, '../frontend');
const LANDING = join(FRONTEND, 'features/landing');
const read = (path: string) => readFileSync(join(LANDING, path), 'utf8');

describe('pausedFrom', () => {
  test('only the kept word for paused counts as paused', () => {
    expect(pausedFrom('paused')).toBe(true);
    expect(pausedFrom(null)).toBe(false);
    expect(pausedFrom('')).toBe(false);
    expect(pausedFrom('true')).toBe(false);
    expect(pausedFrom('Paused')).toBe(false);
  });
});

describe('motionRuns', () => {
  test('runs only when neither the system nor the visitor asked it to stop', () => {
    expect(motionRuns({ reduced: false, paused: false })).toBe(true);
    expect(motionRuns({ reduced: false, paused: true })).toBe(false);
    expect(motionRuns({ reduced: true, paused: false })).toBe(false);
    expect(motionRuns({ reduced: true, paused: true })).toBe(false);
  });
});

describe('the kept choice', () => {
  const store = new Map<string, string>();
  let heard = 0;
  const hear = () => {
    heard += 1;
  };
  const was = { window: globalThis.window, localStorage: globalThis.localStorage };

  beforeEach(() => {
    store.clear();
    heard = 0;
    const target = new EventTarget();
    Object.assign(globalThis, {
      window: target,
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });
    target.addEventListener('robis:landing-motion', hear);
  });

  afterEach(() => {
    Object.assign(globalThis, was);
  });

  test('is kept under a robis key and read back', () => {
    expect(MOTION_KEY.startsWith('robis.')).toBe(true);
    expect(motionPausedNow()).toBe(false);
    saveMotionPaused(true);
    expect(store.get(MOTION_KEY)).toBe('paused');
    expect(motionPausedNow()).toBe(true);
  });

  test('playing again leaves nothing kept', () => {
    saveMotionPaused(true);
    saveMotionPaused(false);
    expect(store.has(MOTION_KEY)).toBe(false);
    expect(motionPausedNow()).toBe(false);
  });

  test('tells the page each time it changes', () => {
    saveMotionPaused(true);
    saveMotionPaused(false);
    expect(heard).toBe(2);
  });

  test('a browser that refuses storage still pauses for the page', () => {
    Object.assign(globalThis, {
      localStorage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
        removeItem: () => {
          throw new Error('denied');
        },
      },
    });
    expect(motionPausedNow()).toBe(false);
    expect(() => saveMotionPaused(true)).not.toThrow();
    expect(heard).toBe(1);
  });
});

describe('what the choice holds', () => {
  const hero = read('hero.css');
  const features = read('features.css');

  test('the opening drifts hold where they are', () => {
    for (const part of ['[data-spark]', '[data-spark-shape]', '[data-piece-drift]']) {
      expect(hero).toContain(`[data-landing][data-motion-paused] ${part}`);
    }
    const rule = hero.slice(hero.indexOf('[data-landing][data-motion-paused]'));
    expect(rule.slice(0, rule.indexOf('}'))).toContain('animation-play-state: paused');
  });

  test('the feature scenes rest in their final state, as under reduced motion', () => {
    const at = features.indexOf('[data-landing][data-motion-paused] [data-scene] *');
    expect(at).toBeGreaterThan(-1);
    const rule = features.slice(at, features.indexOf('}', at));
    expect(rule).toContain('animation: none');
  });

  test('every part that moves on by a timer asks the one hook', () => {
    for (const file of ['auto-advance.tsx', 'tile-board.tsx', 'dot-field.tsx']) {
      expect(read(file)).toContain('useLandingMotion()');
    }
  });

  test('the page marks itself paused from the same choice', () => {
    const page = readFileSync(join(FRONTEND, 'features/landing/landing-page.tsx'), 'utf8');
    expect(page).toContain('useMotionPaused()');
    expect(page).toContain("'data-motion-paused':");
  });

  test('the control is a named text toggle with room for a finger, gone under reduced motion', () => {
    const toggle = read('motion-toggle.tsx');
    expect(toggle).toContain('aria-pressed={paused}');
    expect(toggle).toContain('Pause motion');
    expect(toggle).toContain('motion-reduce:hidden');
    expect(toggle).toContain('focus-visible:ring-2');
    expect(toggle).toContain('py-3');
    expect(toggle).not.toContain('PauseIcon');
  });

  test('it sits in the footer on the home page, and the header stays clean', () => {
    expect(read('public-header.tsx')).not.toContain('MotionToggle');
    expect(read('footer.tsx')).toContain('{pauseMotion ? <MotionToggle /> : null}');
    expect(read('site-frame.tsx')).toContain('<SiteFooter pauseMotion={home} />');
  });
});
