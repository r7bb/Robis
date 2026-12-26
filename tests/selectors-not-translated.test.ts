import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '@robis/web/lib/i18n/messages/en.ts';

/**
 * App code that finds an element by its label breaks once that label
 * follows the chosen language: in Spanish the English words are gone.
 * Labels still used as selectors must therefore not be translated words;
 * once one is translated, its selector moves to a data attribute (as the
 * new issue box and the delete button did).
 */

const SELECTOR_FILES = ['frontend/lib/empty-views.ts'];
const LABEL_SELECTOR = /\[aria-label[\^*$]?="([^"]+)"\]/g;

describe('labels app code finds elements by', () => {
  test('are not words that change with the language', () => {
    const translated = new Set(Object.values(en as Record<string, string>));
    const used = SELECTOR_FILES.flatMap((file) =>
      [...readFileSync(join(import.meta.dir, '..', file), 'utf8').matchAll(LABEL_SELECTOR)].map(
        (match) => match[1]!,
      ),
    );
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((label) => translated.has(label))).toEqual([]);
  });
});
