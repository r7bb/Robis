import { describe, expect, test } from 'bun:test';
import {
  ARRIVE_MS,
  arrivalVerdict,
  MORPH_MS,
  mayMorph,
  morphNames,
  onScreen,
  plainClick,
  TITLE_MS,
} from '@robis/web/lib/issue-morph.ts';
import { SPRING, springOr } from '@robis/web/lib/spring.ts';

/**
 * An issue opening out of its card (lib/issue-morph.ts): the names that pair
 * the card with the peek or page, when a morph may play, how long the screen
 * is held for the far end, and which clicks it may take over. How it looks
 * is checked in a browser.
 */

const IDENT = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;

describe('the names a morph gives', () => {
  test('one box name and one title name for an issue, told apart', () => {
    const names = morphNames('4f1c2a9e-0b3d-4c55-9a1e-77d0c2b1e001');
    expect(names.box).toBe('issue-box-4f1c2a9e-0b3d-4c55-9a1e-77d0c2b1e001');
    expect(names.title).toBe('issue-title-4f1c2a9e-0b3d-4c55-9a1e-77d0c2b1e001');
    expect(names.box).not.toBe(names.title);
  });

  test('each issue its own, so two cards never share a name', () => {
    expect(morphNames('a').box).not.toBe(morphNames('b').box);
    expect(morphNames('a').title).not.toBe(morphNames('b').title);
  });

  test('always a valid CSS name, whatever the id holds', () => {
    for (const id of ['', '1', 'a b', 'x.y#z', 'émoji 😀', 'none', 'auto', '--x']) {
      const names = morphNames(id);
      expect(names.box).toMatch(IDENT);
      expect(names.title).toMatch(IDENT);
      expect(['none', 'auto']).not.toContain(names.box);
    }
  });
});

describe('when a morph may play', () => {
  const welcome = { supported: true, reducedMotion: false, visible: true };

  test('with view transitions, motion welcome and the tab showing', () => {
    expect(mayMorph(welcome)).toBe(true);
  });

  test('never without the API, under reduced motion, or in a hidden tab', () => {
    expect(mayMorph({ ...welcome, supported: false })).toBe(false);
    expect(mayMorph({ ...welcome, reducedMotion: true })).toBe(false);
    expect(mayMorph({ ...welcome, visible: false })).toBe(false);
  });
});

describe('waiting for the far end', () => {
  test('goes at once when the box and its title are both there', () => {
    expect(arrivalVerdict(0, { box: true, title: true })).toBe('go');
  });

  test('gives the title a short while, then goes with the box alone', () => {
    expect(arrivalVerdict(TITLE_MS - 1, { box: true, title: false })).toBe('wait');
    expect(arrivalVerdict(TITLE_MS, { box: true, title: false })).toBe('go');
  });

  test('never holds the screen past its limit, even with nothing found', () => {
    expect(arrivalVerdict(ARRIVE_MS - 1, { box: false, title: false })).toBe('wait');
    expect(arrivalVerdict(ARRIVE_MS, { box: false, title: false })).toBe('go');
    expect(ARRIVE_MS).toBeLessThan(1000);
  });

  test('a morph is quick: between 250 and 350 milliseconds', () => {
    expect(MORPH_MS).toBeGreaterThanOrEqual(250);
    expect(MORPH_MS).toBeLessThanOrEqual(350);
  });
});

describe('a box on screen', () => {
  const viewport = { width: 1000, height: 800 };
  const box = (top: number, left: number, width = 200, height = 60) => ({
    top,
    left,
    width,
    height,
    bottom: top + height,
    right: left + width,
  });

  test('in view, or partly in view', () => {
    expect(onScreen(box(100, 100), viewport)).toBe(true);
    expect(onScreen(box(-30, 100), viewport)).toBe(true);
    expect(onScreen(box(780, 900), viewport)).toBe(true);
  });

  test('not when scrolled out of view or drawn at no size', () => {
    expect(onScreen(box(-60, 100), viewport)).toBe(false);
    expect(onScreen(box(800, 100), viewport)).toBe(false);
    expect(onScreen(box(100, 1000), viewport)).toBe(false);
    expect(onScreen(box(100, -200), viewport)).toBe(false);
    expect(onScreen(box(100, 100, 0, 0), viewport)).toBe(false);
  });
});

describe('the clicks a morph may take over', () => {
  const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  test('a plain left click', () => {
    expect(plainClick(plain)).toBe(true);
  });

  test('not one asking for a new tab or window, or another button', () => {
    expect(plainClick({ ...plain, metaKey: true })).toBe(false);
    expect(plainClick({ ...plain, ctrlKey: true })).toBe(false);
    expect(plainClick({ ...plain, shiftKey: true })).toBe(false);
    expect(plainClick({ ...plain, altKey: true })).toBe(false);
    expect(plainClick({ ...plain, button: 1 })).toBe(false);
  });
});

describe('the shared spring', () => {
  test('a linear() curve that starts at 0 and settles at 1', () => {
    expect(SPRING.startsWith('linear(0,')).toBe(true);
    expect(SPRING.endsWith(' 1)')).toBe(true);
  });

  test('the fallback where CSS cannot be asked', () => {
    // Bun has no CSS object, as a server render has none.
    expect(springOr('ease')).toBe('ease');
  });
});
