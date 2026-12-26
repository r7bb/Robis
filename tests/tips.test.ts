import { describe, expect, test } from 'bun:test';
import { messageMenuTip } from '@robis/web/lib/tips.ts';

describe('the tip that a message has a menu', () => {
  test('with a mouse: a right click, or Shift-F10', () => {
    expect(messageMenuTip(false)).toBe(
      'Right-click a message, or press Shift-F10, for its actions.',
    );
  });

  test('on a touch screen: press and hold', () => {
    expect(messageMenuTip(true)).toBe('Press and hold a message for its actions.');
  });

  test('in Spanish, both ways', () => {
    expect(messageMenuTip(false, 'es')).toBe(
      'Haz clic derecho en un mensaje, o pulsa Mayús-F10, para ver sus acciones.',
    );
    expect(messageMenuTip(true, 'es')).toBe('Mantén pulsado un mensaje para ver sus acciones.');
  });
});
