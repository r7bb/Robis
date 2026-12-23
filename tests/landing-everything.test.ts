import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GROUPS, PARTS } from '@robis/web/features/landing/everything-copy.ts';
import { partForKey } from '@robis/web/features/landing/everything-keys.ts';

/**
 * The rest of what a team needs (`everything.tsx`): one part featured at a
 * time, cycling by itself, with every part's name as a pill under it. The
 * data and the keys are checked here; how it looks is checked in a browser.
 */

const LANDING = join(import.meta.dir, '../frontend/features/landing');
const view = readFileSync(join(LANDING, 'everything.tsx'), 'utf8');
const style = readFileSync(join(LANDING, 'everything.css'), 'utf8');

describe('the rest of what a team needs', () => {
  test('every group has parts, and every part names a group, an icon drawn for it and one short line', () => {
    for (const group of GROUPS) expect(PARTS.some((part) => part.group === group)).toBe(true);
    for (const part of PARTS) {
      expect(view).toContain(`  ${part.icon}: `);
      expect(part.line.length).toBeLessThanOrEqual(80);
      expect(part.line).not.toMatch(/[–—]/);
      expect(part.title).not.toMatch(/[–—]/);
    }
    expect(new Set(PARTS.map((part) => part.title)).size).toBe(PARTS.length);
  });

  test('the pills are tabs of one list, and the featured line is their panel', () => {
    expect(view).toContain('role="tablist"');
    expect(view).toContain('role="tab"');
    expect(view).toContain('aria-selected={selected}');
    expect(view).toContain('tabIndex={selected ? 0 : -1}');
    expect(view).toContain('role="tabpanel"');
    expect(view).toMatch(/aria-controls=\{`\$\{id\}-panel`\}/);
    expect(view).toMatch(/aria-labelledby=\{`\$\{id\}-tab-\$\{shown\}`\}/);
  });

  test('pointing at a pill, focusing it or clicking it features that part', () => {
    expect(view).toContain('onPointerEnter={() => feature(index)}');
    expect(view).toContain('onFocus={() => feature(index)}');
    expect(view).toContain('onClick={() => feature(index)}');
  });

  test('the cycle runs on the shared auto-advance line, a little over two seconds a part', () => {
    expect(view).toContain("from './auto-advance.tsx'");
    expect(view).toContain('useAutoAdvance');
    expect(view).toContain('<ProgressLine');
    expect(view).toContain('{...auto.hostProps}');
    const dwell = Number(view.match(/const DWELL_MS = (\d+);/)?.[1]);
    expect(dwell).toBeGreaterThanOrEqual(2000);
    expect(dwell).toBeLessThanOrEqual(3000);
  });

  test('the featured line moves only where motion is wanted', () => {
    const wanted = style.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(wanted).toBeGreaterThan(-1);
    const before = style.slice(0, wanted);
    expect(before).not.toMatch(/\b(transition|animation)\s*:/);
    expect(style.slice(wanted)).toMatch(/\[data-feature\] \{\s*translate: [^;]+;\s*transition:/);
  });
});

describe('the keys that move among the parts', () => {
  test('the arrows step to the part beside, wrapping round at either end', () => {
    expect(partForKey(0, 'ArrowRight', 20)).toBe(1);
    expect(partForKey(19, 'ArrowRight', 20)).toBe(0);
    expect(partForKey(0, 'ArrowLeft', 20)).toBe(19);
    expect(partForKey(7, 'ArrowLeft', 20)).toBe(6);
  });

  test('Home and End go to the first and the last part', () => {
    expect(partForKey(9, 'Home', 20)).toBe(0);
    expect(partForKey(3, 'End', 20)).toBe(19);
  });

  test('any other key, or no parts at all, moves nothing', () => {
    expect(partForKey(4, 'Enter', 20)).toBeNull();
    expect(partForKey(4, 'a', 20)).toBeNull();
    expect(partForKey(0, 'ArrowRight', 0)).toBeNull();
  });
});
