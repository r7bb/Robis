import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

/**
 * Every page names the browser tab, so a person with several tabs open, or
 * a screen reader announcing the page, knows where they are (WCAG 2.4.2).
 * A sweep on 2026-12-28 found Account, Share, the guides, first run, the
 * empty Boards page and the front-door steps (reset password, verify email,
 * change email and the rest) all left at plain "Robis".
 *
 * A page names its tab with `usePageTitle`, a shared frame that calls it,
 * or server metadata on the page or its layout. This walks each page and
 * what it imports from features and components, two files deep.
 */
const ROOT = join(import.meta.dir, '..');
const APP = join(ROOT, 'frontend/app');

/** Pages that only send you elsewhere, so the tab is named where you land. */
const ONLY_REDIRECT = new Set([
  'go/[place]/page.tsx',
  'workspaces/[workspaceId]/(board)/activity/page.tsx',
  'workspaces/[workspaceId]/(board)/calendar/page.tsx',
]);

const NAMES_TAB = /usePageTitle|PageFrame|export const metadata|generateMetadata/;

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return pages(path);
    return entry === 'page.tsx' ? [path] : [];
  });
}

function resolve(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@robis/web/'))
    base = join(ROOT, 'frontend', spec.slice('@robis/web/'.length));
  else if (spec.startsWith('.')) base = normalize(join(dirname(from), spec));
  else return null;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, join(base, 'index.tsx')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function namesTab(file: string, depth: number, seen: Set<string>): boolean {
  if (seen.has(file)) return false;
  seen.add(file);
  const source = readFileSync(file, 'utf8');
  if (NAMES_TAB.test(source)) return true;
  if (depth === 0) return false;
  for (const [, spec] of source.matchAll(/from '([^']+)'/g)) {
    const next = spec ? resolve(file, spec) : null;
    if (next && /\/(features|components)\//.test(next) && namesTab(next, depth - 1, seen)) {
      return true;
    }
  }
  return false;
}

function layoutNamesTab(page: string): boolean {
  const layout = join(dirname(page), 'layout.tsx');
  return existsSync(layout) && /metadata/.test(readFileSync(layout, 'utf8'));
}

describe('every page names the browser tab', () => {
  test('no page is left at plain Robis', () => {
    const unnamed = pages(APP)
      .map((page) => ({ page, rel: page.slice(APP.length + 1) }))
      .filter(({ rel }) => !ONLY_REDIRECT.has(rel))
      .filter(({ page }) => !layoutNamesTab(page) && !namesTab(page, 2, new Set()))
      .map(({ rel }) => rel);
    expect(unnamed).toEqual([]);
  });

  test('a front-door step names the tab after its heading, and signing in keeps its own', () => {
    const door = readFileSync(join(ROOT, 'frontend/components/front-door/front-door.tsx'), 'utf8');
    expect(door).toContain('usePageTitle(title)');
    // Only a step with its own heading claims the tab: with nothing to say,
    // the hook would set plain "Robis" over the sign-in page's server title.
    expect(door).toContain('{title ? <StepTitle title={title} /> : null}');
  });

  test('the pages that only redirect still do', () => {
    for (const rel of ONLY_REDIRECT) {
      expect(readFileSync(join(APP, rel), 'utf8')).toMatch(/redirect\(|router\.replace\(/);
    }
  });
});
