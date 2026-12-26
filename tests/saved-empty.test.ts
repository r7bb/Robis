import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

const source = readFileSync(
  join(import.meta.dir, '../frontend/features/chat/saved-view.tsx'),
  'utf8',
).replace(/\s+/g, ' ');

describe('the Saved page with nothing saved', () => {
  test('names the empty list for what it is, under the Saved messages heading', () => {
    expect(source).toContain("t('saved.empty')");
    expect(en['saved.empty']).toBe('No saved messages yet');
    expect(en['saved.messages']).toBe('Saved messages');
    // The Saved page's own words: the feed's Saved tab keeps its "Nothing saved yet".
    const savedPage = Object.entries(en)
      .filter(([key]) => key.startsWith('saved.'))
      .map(([, words]) => words);
    expect(savedPage).not.toContain('Nothing saved yet');
    expect(source).not.toContain('Nothing saved yet');
  });

  test('says how to save a message and how to star an issue, in plain order', () => {
    expect(source).toContain("t('saved.emptyHint')");
    expect(en['saved.emptyHint']).toBe(
      'Choose Save on a chat message to keep it here. Star an issue and it shows on this page too.',
    );
    expect(en['saved.emptyHint']).not.toContain('among a chat message’s actions');
  });

  test('says it in Spanish, naming Save as the chat names it', () => {
    expect(es['saved.empty']).toBe('Todavía no hay mensajes guardados');
    expect(es['saved.emptyHint']).toContain(es['chat.save']);
  });
});
