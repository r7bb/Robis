import { describe, expect, test } from 'bun:test';
import { DEMO_WORKSPACE } from '@robis/shared';
import { outlineOf } from '@robis/web/features/documents/outline.ts';

/**
 * The demo document shows off its own contents list: its title and
 * sections are written as headings, so a visitor to a sandbox sees the
 * contents appear and can jump by them, as the hint under the page says.
 */
describe('the demo document', () => {
  test('has a heading for its title and each section', () => {
    const titles = outlineOf(DEMO_WORKSPACE.document.body).map((h) => `${h.level} ${h.title}`);
    expect(titles).toEqual([
      '1 Relaunch plan',
      '2 What we are doing',
      '2 Who decides what',
      '2 Open questions',
    ]);
  });
});
