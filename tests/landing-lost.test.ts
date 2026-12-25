import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOST_PATH_MAX,
  LOST_WAYS,
  lostPath,
  NEAR_PAGES,
  nearestPage,
  workspaceHome,
} from '@robis/web/features/landing/lost-path.ts';

const APP = join(import.meta.dir, '..', 'frontend', 'app');

/** A visitor who followed a dead link sees the address they asked for. */
describe('the address on the not-found page', () => {
  test('is shown as it was asked for when short', () => {
    expect(lostPath('/pricing')).toBe('/pricing');
  });

  test('is the root when there is nothing to show', () => {
    expect(lostPath('')).toBe('/');
    expect(lostPath(null)).toBe('/');
    expect(lostPath(undefined)).toBe('/');
  });

  test('keeps both ends of a long one, cut in the middle', () => {
    const long = `/docs/${'a'.repeat(80)}/the-end`;
    const shown = lostPath(long);
    expect(shown.length).toBe(LOST_PATH_MAX);
    expect(shown.startsWith('/docs/')).toBe(true);
    expect(shown.endsWith('/the-end')).toBe(true);
    expect(shown).toContain('…');
  });
});

describe('the ways back', () => {
  test('each lead to a page that exists', () => {
    for (const way of LOST_WAYS) {
      const page =
        way.href === '/' ? join(APP, 'page.tsx') : join(APP, way.href.slice(1), 'page.tsx');
      expect(existsSync(page)).toBe(true);
    }
  });

  test('the app has a page for a missing address', () => {
    expect(existsSync(join(APP, 'not-found.tsx'))).toBe(true);
  });
});

/** A near miss for a real page is offered as the page it most likely meant. */
describe('the page a mistyped address meant', () => {
  test('is found through a slip, a missing dash or a different case', () => {
    expect(nearestPage('/whatsnew')?.href).toBe('/whats-new');
    expect(nearestPage('/Whats-New')?.href).toBe('/whats-new');
    expect(nearestPage('/how-it-work')?.href).toBe('/how-it-works');
    expect(nearestPage('/dowload')?.href).toBe('/download');
    expect(nearestPage('/privcy')?.href).toBe('/privacy');
    expect(nearestPage('/tri')?.href).toBe('/try');
  });

  test('is the page itself when only what follows it was wrong', () => {
    expect(nearestPage('/whats-new/an-old-entry')?.href).toBe('/whats-new');
  });

  test('is nothing when the address is not close to any page', () => {
    expect(nearestPage('/pricing')).toBeNull();
    expect(nearestPage('/blog/2024/hello')).toBeNull();
    expect(nearestPage('/x')).toBeNull();
    expect(nearestPage('/')).toBeNull();
    expect(nearestPage('')).toBeNull();
    expect(nearestPage(null)).toBeNull();
  });

  test('every page it can offer exists', () => {
    for (const page of NEAR_PAGES) {
      expect(existsSync(join(APP, page.href.slice(1), 'page.tsx'))).toBe(true);
    }
  });
});

/** A dead link inside a workspace offers that workspace's home, and nothing else does. */
describe('the way back into a workspace', () => {
  const ws = '28f9d182-61bf-44c6-9905-c52f38ce3a45';

  test('is the workspace a missing page inside it belongs to', () => {
    expect(workspaceHome(`/workspaces/${ws}/documents`)).toBe(`/workspaces/${ws}`);
    expect(workspaceHome(`/workspaces/${ws}/issues/nope/more/`)).toBe(`/workspaces/${ws}`);
  });

  test('reads the id in any case and gives it back lowercase', () => {
    expect(workspaceHome(`/workspaces/${ws.toUpperCase()}/x`)).toBe(`/workspaces/${ws}`);
  });

  test('is not offered for the workspace itself, a public page or a bad id', () => {
    expect(workspaceHome(`/workspaces/${ws}`)).toBeNull();
    expect(workspaceHome(`/workspaces/${ws}/`)).toBeNull();
    expect(workspaceHome('/pricing')).toBeNull();
    expect(workspaceHome('/workspaces/not-an-id/x')).toBeNull();
    expect(workspaceHome(`//workspaces/${ws}/x`)).toBeNull();
    expect(workspaceHome(null)).toBeNull();
  });
});
