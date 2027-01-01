import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { errorReason, pageTitle } from '@robis/web/lib/tab-title.ts';

const errorTabTitle = (message: string) => pageTitle(errorReason(message));

/**
 * A page that could not open its thing (not found, not allowed) names the
 * browser tab with why, rather than leave it at plain Robis: an issue that
 * does not exist read "Robis" in the tab while the page said it was not
 * found.
 */
describe('an error names the tab', () => {
  test.each([
    ['Meeting not found', 'Meeting not found · Robis'],
    ['No se encontró lo que buscabas.', 'No se encontró lo que buscabas · Robis'],
    ['You do not have permission to do that. ', 'You do not have permission to do that · Robis'],
    ['Wait. Then try again.', 'Wait. Then try again · Robis'],
  ] as const)('%p', (message, title) => {
    expect(errorTabTitle(message)).toBe(title);
  });

  test('a long reason is cut, as any part of a tab is', () => {
    const title = errorTabTitle(`${'x'.repeat(80)}.`);
    expect(title.endsWith('… · Robis')).toBe(true);
    expect(title.length).toBeLessThan(80);
  });
});

describe('ErrorState names the tab', () => {
  test('through a client part, so the shared primitives stay server-safe', () => {
    const root = join(import.meta.dir, '..', 'frontend/components/ui');
    const primitives = readFileSync(join(root, 'primitives.tsx'), 'utf8');
    const part = readFileSync(join(root, 'error-tab-title.tsx'), 'utf8');
    expect(primitives).not.toContain("'use client'");
    expect(primitives).toMatch(/<ErrorTabTitle message=\{message\} \/>/);
    expect(part.startsWith("'use client';")).toBe(true);
    expect(part).toContain('usePageTitle(');
  });
});
