import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  placeTip,
  TIP_DELAY_MS,
  TIP_GAP_PX,
  TIP_WARM_MS,
  tipDelay,
  titleRole,
} from '@robis/web/lib/tip-timing.ts';

describe('tooltip timing', () => {
  test('the first tooltip waits a moment', () => {
    expect(tipDelay(10_000, false, null)).toBe(TIP_DELAY_MS);
  });

  test('the next one shows at once, while one shows or just after it went', () => {
    expect(tipDelay(10_000, true, null)).toBe(0);
    expect(tipDelay(10_000, false, 10_000 - TIP_WARM_MS)).toBe(0);
  });

  test('after a pause with none shown, the wait comes back', () => {
    expect(tipDelay(10_000, false, 10_000 - TIP_WARM_MS - 1)).toBe(TIP_DELAY_MS);
  });
});

describe('where a tooltip goes', () => {
  const view = { width: 1000, height: 800 };
  const tip = { width: 120, height: 24 };

  test('centred under what it names', () => {
    const at = placeTip({ left: 400, top: 100, width: 40, height: 20 }, tip, view);
    expect(at).toEqual({ left: 360, top: 120 + TIP_GAP_PX, side: 'below' });
  });

  test('above it when there is no room below', () => {
    const at = placeTip({ left: 400, top: 770, width: 40, height: 20 }, tip, view);
    expect(at.side).toBe('above');
    expect(at.top).toBe(770 - TIP_GAP_PX - 24);
  });

  test('kept inside the window at either edge', () => {
    expect(placeTip({ left: 0, top: 10, width: 20, height: 20 }, tip, view).left).toBe(TIP_GAP_PX);
    expect(placeTip({ left: 990, top: 10, width: 10, height: 20 }, tip, view).left).toBe(
      1000 - 120 - TIP_GAP_PX,
    );
  });
});

describe('what a screen reader hears while a title is lifted', () => {
  test('a title that was the only name stays the name', () => {
    expect(titleRole('Star', { ariaLabel: null, labelledBy: false, text: '' })).toBe('name');
  });

  test('a title that only repeats the name adds nothing', () => {
    expect(titleRole('Star', { ariaLabel: 'Star', labelledBy: false, text: '' })).toBe('none');
    expect(titleRole('Reply', { ariaLabel: null, labelledBy: false, text: ' Reply ' })).toBe(
      'none',
    );
  });

  test('a title that says more becomes a description', () => {
    expect(titleRole('Reply (R)', { ariaLabel: null, labelledBy: false, text: 'Reply' })).toBe(
      'describe',
    );
    expect(titleRole('Due Friday', { ariaLabel: null, labelledBy: true, text: '' })).toBe(
      'describe',
    );
  });
});

describe('one tooltip for the whole app', () => {
  test('the root layout mounts the layer once', () => {
    const layout = readFileSync('frontend/app/layout.tsx', 'utf8');
    expect(layout.match(/<TipLayer \/>/g)?.length).toBe(1);
  });

  test('it shows for a mouse and keyboard focus, and Escape, a press and scrolling put it away', () => {
    const layer = readFileSync('frontend/components/tip-layer.tsx', 'utf8');
    expect(layer).toContain("event.pointerType !== 'mouse'");
    expect(layer).toContain("matches(':focus-visible')");
    expect(layer).toContain("event.key !== 'Escape'");
    expect(layer).toContain("addEventListener('pointerdown', onDown");
    expect(layer).toContain("addEventListener('scroll', hide");
    expect(layer).toContain('role="tooltip"');
  });

  test('the first fades in only with motion allowed, and the instant ones do not', () => {
    const css = readFileSync('frontend/app/globals.css', 'utf8');
    expect(css).toMatch(
      /prefers-reduced-motion: no-preference\) \{\s*\.tip-layer:popover-open:not\(\[data-instant\]\)/,
    );
  });
});
