import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '@robis/web/lib/i18n/messages/en.ts';

/**
 * The mark that says something on Everyone is waiting sits beside the word
 * it belongs to, as a tab's badge does, not off in the tab's far corner.
 */
const tabs = readFileSync(join(import.meta.dir, '../frontend/features/feed/feed-tabs.tsx'), 'utf8');

describe('the waiting mark on the Everyone tab', () => {
  test('follows the label inline instead of being pinned to the corner', () => {
    expect(tabs).not.toContain('absolute right-2 top-2');
    expect(tabs).toContain(
      'ml-1.5 inline-block size-1.5 shrink-0 rounded-full bg-accent align-middle',
    );
  });

  test('is still hidden from readers, who hear it in words instead', () => {
    expect(tabs).toContain(`<span className="sr-only"> {t('feed.tab.waiting')}</span>`);
    expect(en['feed.tab.waiting']).toBe('(something waiting)');
  });
});
