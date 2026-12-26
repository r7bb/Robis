import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ACCOUNT_GROUPS,
  ACCOUNT_SECTIONS,
  SANDBOX_ACCOUNT_SECTIONS,
} from '@robis/web/lib/account-sections.ts';

/**
 * The account page's Jump to list and the palette's account entries come
 * from one list. Done when every section it names is on the page, under
 * the same id and in the same order, every section the page has is in it,
 * and none is listed twice.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
const page = read('frontend/app/account/page.tsx');
const deleting = read('frontend/features/account/delete-account.tsx');

/** The ids the full account page gives its sections (not the sandbox's). */
function idsOnPage(): string[] {
  const full = page.slice(page.indexOf('function FullAccount'));
  const ids = [...full.matchAll(/<Section id="([^"]+)"/g)].map((m) => m[1]!);
  return [...new Set(ids)];
}

describe('the account sections', () => {
  test('each one listed is a section of the page, under that id', () => {
    for (const section of ACCOUNT_SECTIONS) {
      const anchored =
        page.includes(`id="${section.id}"`) || deleting.includes(`id="${section.id}"`);
      expect(anchored ? section.id : `${section.id} is not on the page`).toBe(section.id);
    }
  });

  test('every section of the page is listed', () => {
    const listed = new Set(ACCOUNT_SECTIONS.map((section) => section.id));
    expect(idsOnPage().filter((id) => !listed.has(id))).toEqual([]);
    // No section of the page is left without an id to jump to (its title comes from it).
    expect(page.match(/<Section(?![^>]*\bid=")[\s>][^>]*>/g) ?? []).toEqual([]);
    expect(idsOnPage().length).toBeGreaterThan(10);
  });

  test('the page shows them in the order listed', () => {
    const start = page.indexOf('function FullAccount');
    const full = page.slice(start, page.indexOf('\n}\n', start));
    const where = (id: string) => {
      const inline = full.indexOf(`id="${id}"`);
      if (inline >= 0) return inline;
      // Sections drawn by their own component: where that component is placed.
      const parts: Record<string, string> = {
        profile: '<ProfileSection',
        password: '<PasswordSection',
        sessions: '<SessionsSection',
        'delete-account': '<DeleteAccount',
      };
      return full.indexOf(parts[id] ?? `missing ${id}`);
    };
    const places = ACCOUNT_SECTIONS.map((section) => where(section.id));
    expect(places.every((place) => place >= 0)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  test('none is listed twice, and no group is empty', () => {
    const ids = ACCOUNT_SECTIONS.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const group of ACCOUNT_GROUPS) expect(group.sections.length).toBeGreaterThan(0);
  });

  test("a sandbox's few are exactly the sections its own page has", () => {
    const start = page.indexOf('function SandboxAccount');
    const sandbox = page.slice(start, page.indexOf('\n}\n', start));
    const ids = [...sandbox.matchAll(/id="([^"]+)"/g)].map((m) => m[1]!);
    expect(SANDBOX_ACCOUNT_SECTIONS.map((section) => section.id)).toEqual(ids);
  });
});
