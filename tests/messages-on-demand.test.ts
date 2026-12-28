import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { loadMessages, translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * Every language's words were in the script every page loads: about 212 kB
 * gzipped on the landing page alone (measured on robis.me 2026-12-28), half
 * of it Spanish that an English reader never sees. English stays in the
 * page; another language comes in its own file the first time someone
 * reads in it, and the app switches once it is here, so it never shows a
 * mix. If it cannot be fetched, the words stay English.
 */
const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

describe('words in another language, fetched when needed', () => {
  test('only English is written into the lookup; Spanish is a dynamic import', () => {
    const source = read('lib/i18n/translate.ts');
    expect(source).not.toMatch(/^import[^;]*messages\/es/m);
    expect(source).toContain("import('./messages/es.ts')");
  });

  test('once fetched, the words are the language’s own', async () => {
    await loadMessages('es');
    expect(translate('es', 'account.title')).toBe(es['account.title']);
  });

  test('fetching twice is fine and English needs no fetch', async () => {
    await loadMessages('es');
    await loadMessages('en');
    expect(translate('en', 'account.title')).toBe('Account');
  });

  test('the app shows a language only after its words are here', () => {
    const provider = read('lib/i18n/locale-context.tsx');
    const effect = provider.slice(provider.indexOf('loadMessages(next)'));
    expect(effect.indexOf('setLocale(next)')).toBeGreaterThan(0);
    // A failed fetch still lets the page carry on, in English words.
    expect(effect.slice(0, effect.indexOf('setLocale(next)'))).toContain('.catch(');
  });
});
