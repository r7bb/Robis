import { describe, expect, test } from 'bun:test';
import {
  KEYS_START,
  type KeyName,
  type KeysState,
  keyFromEvent,
  press,
  pressLegend,
} from '@robis/web/features/how-it-works/keys-model.ts';

/*
 * The practice board on How it works answers the real board's keys. These
 * press them without a browser, and check the demo leaves alone the keys
 * that belong to the browser.
 */

function pressAll(keys: KeyName[], state: KeysState = KEYS_START): KeysState {
  return keys.reduce(press, state);
}

const plain = { metaKey: false, ctrlKey: false, altKey: false };

describe('which keys the board takes', () => {
  test('its own letters, slash and Esc', () => {
    expect(keyFromEvent({ ...plain, key: 'J' })).toBe('j');
    expect(keyFromEvent({ ...plain, key: '/' })).toBe('/');
    expect(keyFromEvent({ ...plain, key: 'Escape' })).toBe('escape');
  });

  test('Cmd K or Ctrl K, and no other chord', () => {
    expect(keyFromEvent({ ...plain, metaKey: true, key: 'k' })).toBe('mod+k');
    expect(keyFromEvent({ ...plain, ctrlKey: true, key: 'k' })).toBe('mod+k');
    expect(keyFromEvent({ ...plain, metaKey: true, key: 'c' })).toBeNull();
    expect(keyFromEvent({ ...plain, altKey: true, key: 'j' })).toBeNull();
  });

  test('Tab, Space and arrows pass through to the page', () => {
    for (const key of ['Tab', ' ', 'ArrowDown', 'Enter']) {
      expect(keyFromEvent({ ...plain, key })).toBeNull();
    }
  });
});

describe('pressing keys', () => {
  test('J and K move the selection and stop at the ends', () => {
    const down = pressAll(['j', 'j']);
    expect(down.selected).toBe(2);
    const top = pressAll(['k', 'k', 'k'], down);
    expect(top.selected).toBe(0);
    expect(top.said).toContain('already at the first card');
  });

  test('C puts a new issue at the top and selects it', () => {
    const next = pressAll(['j', 'c']);
    expect(next.cards).toHaveLength(KEYS_START.cards.length + 1);
    expect(next.cards[0]?.key).toBe('ROB-129');
    expect(next.selected).toBe(0);
  });

  test('P then 1 makes the selected card urgent, and nothing else', () => {
    const next = pressAll(['j', 'p', '1']);
    expect(next.cards[1]?.priority).toBe(1);
    expect(
      next.cards.filter((card, index) => card.priority !== KEYS_START.cards[index]?.priority),
    ).toHaveLength(1);
    expect(next.said).toBe('P then 1: ROB-127 is now urgent.');
  });

  test('P then a letter chooses nothing', () => {
    const next = pressAll(['p', 'j']);
    expect(next.choosingPriority).toBe(false);
    expect(next.cards).toEqual(KEYS_START.cards);
  });

  test('slash opens search, and Esc or slash again closes it', () => {
    expect(pressAll(['/']).paletteOpen).toBe(true);
    expect(pressAll(['/', 'escape']).paletteOpen).toBe(false);
    expect(pressAll(['mod+k', 'mod+k']).paletteOpen).toBe(false);
  });

  test('while the palette is open, board keys do nothing', () => {
    const open = pressAll(['/']);
    expect(press(open, 'j')).toBe(open);
  });

  test('a key with nothing to do returns the same state, so the page keeps it', () => {
    expect(press(KEYS_START, 'escape')).toBe(KEYS_START);
  });

  test('every press is a new state; the start is never changed', () => {
    const copy = structuredClone(KEYS_START);
    pressAll(['c', 'j', 'p', '2', '/']);
    expect(KEYS_START).toEqual(copy);
  });
});

describe('tapping the legend', () => {
  test('P plays P then 1', () => {
    expect(pressLegend(KEYS_START, 'p').cards[0]?.priority).toBe(1);
  });

  test('a tap closes an open palette first, then does its own key', () => {
    const open = pressAll(['/']);
    const next = pressLegend(open, 'j');
    expect(next.paletteOpen).toBe(false);
    expect(next.selected).toBe(1);
  });

  test('tapping search while it is open closes it', () => {
    expect(pressLegend(pressAll(['/']), 'search').paletteOpen).toBe(false);
  });
});
