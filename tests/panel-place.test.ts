import { describe, expect, test } from 'bun:test';
import { panelBelow } from '@robis/web/lib/panel-place.ts';

const button = { top: 20, bottom: 52, right: 360 };

describe('a panel opened from a button', () => {
  test('on a phone it spans the screen, a little in from each side, just under the button', () => {
    expect(panelBelow(button, 390)).toEqual({ top: 60, left: 8, right: 8 });
  });

  test('on a wider screen it lines up with the button’s right edge, at its usual width', () => {
    expect(panelBelow({ ...button, right: 1200 }, 1280)).toEqual({
      top: 60,
      right: 80,
      width: 384,
    });
  });

  test('a button at the very edge still leaves the panel a margin', () => {
    expect(panelBelow({ ...button, right: 1280 }, 1280).right).toBe(8);
  });

  test('a panel never ends up wider than the screen leaves room for', () => {
    expect(panelBelow({ ...button, right: 790 }, 800).width).toBeLessThanOrEqual(800 - 16);
  });

  test('a panel can ask for its own width on a wider screen', () => {
    expect(panelBelow({ ...button, right: 1200 }, 1280, 512).width).toBe(512);
    expect(panelBelow(button, 390, 512).width).toBeUndefined();
  });
});
