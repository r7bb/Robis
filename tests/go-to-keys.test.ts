import { describe, expect, test } from 'bun:test';
import { BOARD_SHORTCUTS } from '@robis/web/lib/board-keys.ts';
import {
  GO_TO,
  GO_TO_WINDOW_MS,
  type GoToState,
  goToHref,
  keyshortcutFor,
  readGoToKey,
} from '@robis/web/lib/go-to-keys.ts';

/** G, then a letter, to a workspace page: what each press means. */

const press = (
  key: string,
  extra: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'repeat', boolean>> = {},
) => ({ key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...extra });

/** Read a run of presses at the given times, returning each answer. */
function run(presses: readonly [string, number][]) {
  let state: GoToState = null;
  return presses.map(([key, at]) => {
    const read = readGoToKey(state, press(key), at);
    state = read.state;
    return read;
  });
}

describe('G then a letter', () => {
  test('G waits, and a known letter soon after goes there; both keys are the shortcut’s', () => {
    const [g, f] = run([
      ['g', 1_000],
      ['f', 1_400],
    ]);
    expect(g).toEqual({ state: { since: 1_000 }, used: true });
    expect(f?.used).toBe(true);
    expect(f?.target?.name).toBe('Feed');
    expect(f?.state).toBeNull();
  });

  test('is read in either case', () => {
    const [, r] = run([
      ['G', 0],
      ['R', 100],
    ]);
    expect(r?.target?.name).toBe('Releases');
  });

  test('too late, the letter is left for the page', () => {
    const [, f] = run([
      ['g', 0],
      ['f', GO_TO_WINDOW_MS + 1],
    ]);
    expect(f).toEqual({ state: null, used: false });
  });

  test('a letter it does not know, or Escape, goes through to the page and starts over', () => {
    const [, z, f] = run([
      ['g', 0],
      ['z', 100],
      ['f', 200],
    ]);
    expect(z).toEqual({ state: null, used: false });
    expect(f).toEqual({ state: null, used: false });
    const [, cancelled] = run([
      ['g', 0],
      ['Escape', 100],
    ]);
    expect(cancelled).toEqual({ state: null, used: false });
  });

  test('Shift on its own on the way to the letter changes nothing', () => {
    const [, shift, h] = run([
      ['g', 0],
      ['Shift', 50],
      ['H', 100],
    ]);
    expect(shift).toEqual({ state: { since: 0 }, used: false });
    expect(h?.target?.name).toBe('Home');
  });

  test('G again starts the wait over', () => {
    const [, again, p] = run([
      ['g', 0],
      ['g', 1_000],
      ['p', 1_000 + GO_TO_WINDOW_MS],
    ]);
    expect(again?.state).toEqual({ since: 1_000 });
    expect(p?.target?.name).toBe('People');
  });

  test('not with Ctrl, Cmd or Alt held, and not from a held-down G', () => {
    for (const held of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      expect(readGoToKey(null, press('g', { [held]: true }), 0).used).toBe(false);
      expect(readGoToKey({ since: 0 }, press('f', { [held]: true }), 10)).toEqual({
        state: null,
        used: false,
      });
    }
    expect(readGoToKey(null, press('g', { repeat: true }), 0).used).toBe(false);
  });
});

describe('the table', () => {
  test('each letter goes to one page, and G is not a board key', () => {
    expect(new Set(GO_TO.map((g) => g.key)).size).toBe(GO_TO.length);
    expect(BOARD_SHORTCUTS.flatMap((s) => s.keys.map((k) => k.toLowerCase()))).not.toContain('g');
  });

  test('pages live under the workspace, home at its root; the sidebar names the keys', () => {
    const home = GO_TO.find((g) => g.name === 'Home')!;
    const feed = GO_TO.find((g) => g.name === 'Feed')!;
    expect(goToHref('ws1', home)).toBe('/workspaces/ws1');
    expect(goToHref('ws1', feed)).toBe('/workspaces/ws1/feed');
    expect(keyshortcutFor('feed')).toBe('g f');
    expect(keyshortcutFor('documents')).toBeUndefined();
  });

  test('G then D: your direct messages', () => {
    const direct = GO_TO.find((g) => g.key === 'd')!;
    expect(direct.name).toBe('Direct messages');
    expect(goToHref('ws1', direct)).toBe('/workspaces/ws1/direct');
    expect(keyshortcutFor('direct')).toBe('g d');
  });
});

describe('G then Y: your own profile', () => {
  const you = GO_TO.find((g) => g.key === 'y')!;

  test('your profile, by who you are', () => {
    expect(you.name).toBe('Your profile');
    expect(goToHref('w1', you, 'u1')).toBe('/workspaces/w1/people/u1');
  });

  test('People, while who you are is not known yet', () => {
    expect(goToHref('w1', you)).toBe('/workspaces/w1/people');
  });
});
