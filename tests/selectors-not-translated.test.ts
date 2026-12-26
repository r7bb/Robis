import { describe, expect, test } from 'bun:test';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';

/**
 * App code that finds an element by its label breaks once that label
 * follows the chosen language: in Spanish the English words are gone.
 * Labels still used as selectors must therefore not be translated words;
 * once one is translated, its selector moves to a data attribute (as the
 * new issue box, the delete button and the field that names a new board
 * did).
 */

/** Every field an empty view's button moves to. */
const SELECTORS = Object.values(EMPTY_VIEWS).flatMap((view) =>
  view.action && 'focus' in view.action ? [view.action.focus] : [],
);
/** The quoted values a selector matches against, such as an aria-label's words. */
const QUOTED_VALUE = /\[[\w-]+[~|^$*]?="([^"]+)"\]/g;

describe('the fields app code finds', () => {
  test('are found by something other than words that change with the language', () => {
    const translated = new Set(Object.values(en as Record<string, string>));
    const values = SELECTORS.flatMap((selector) =>
      [...selector.matchAll(QUOTED_VALUE)].map((match) => match[1]!),
    );
    expect(SELECTORS.length).toBeGreaterThan(0);
    expect(values.filter((value) => translated.has(value))).toEqual([]);
  });

  test('include the field that names a new board, by its data attribute', () => {
    expect(EMPTY_VIEWS.boards.action).toEqual({
      label: 'Name the first board',
      focus: 'input[data-new-board]',
    });
  });
});
