import { describe, expect, test } from 'bun:test';
import { SHORTCUT_PLACES, shortcutHref } from '@robis/web/lib/last-workspace.ts';

const ws = '3f2b8c1e-9d4a-4b6f-8e2a-1c5d7e9f0a3b';

describe('shortcutHref', () => {
  test('opens the place in the last workspace', () => {
    expect(shortcutHref('inbox', ws)).toBe(`/workspaces/${ws}/inbox`);
    expect(shortcutHref('chat', ws)).toBe(`/workspaces/${ws}/chat`);
  });

  test('opens the list of workspaces when none was open', () => {
    expect(shortcutHref('inbox', null)).toBe('/workspaces');
  });

  test('does not follow a kept value that is not a workspace id', () => {
    expect(shortcutHref('inbox', '../../evil')).toBe('/workspaces');
    expect(shortcutHref('inbox', '//evil.example')).toBe('/workspaces');
  });

  test('opens the list of workspaces for an unknown place', () => {
    expect(shortcutHref('settings', ws)).toBe('/workspaces');
    expect(shortcutHref('boards', ws)).toBe('/workspaces');
  });

  test('offers every screen but Boards', () => {
    expect([...SHORTCUT_PLACES]).toEqual(['feed', 'chat', 'inbox', 'search']);
  });
});

describe('the manifest shortcuts', () => {
  test('each lands on a place the shortcut page knows', async () => {
    const { default: manifest } = await import('@robis/web/app/manifest.ts');
    const urls = (manifest().shortcuts ?? []).map((shortcut) => shortcut.url);
    expect(urls.length).toBe(SHORTCUT_PLACES.length);
    for (const url of urls) {
      const place = url.replace('/go/', '');
      expect(shortcutHref(place, ws)).toBe(`/workspaces/${ws}/${place}`);
    }
  });
});
