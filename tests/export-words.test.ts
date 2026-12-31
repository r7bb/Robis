import { describe, expect, test } from 'bun:test';
import { exportWords } from '@robis/web/lib/export-words.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * The note that a workspace export is ready (C6) uses the same kind of
 * notification for a yearbook (X4); its payload names which it is, so a
 * yearbook's note says yearbook. One with no kind, from before, reads as
 * an export.
 */

const sentence = (locale: 'en' | 'es', payload: { exportKind?: string }) => {
  const words = exportWords(payload);
  return {
    headline: `${translate(locale, words.of)} Harbour Trust ${translate(locale, words.ready)}`,
    body: translate(locale, words.body),
  };
};

describe('a ready export’s note', () => {
  test('says annual archive for an annual archive, in English and Spanish', () => {
    expect(sentence('en', { exportKind: 'yearbook' })).toEqual({
      headline: 'The annual archive of Harbour Trust is ready',
      body: 'Download it once, from the workspace settings.',
    });
    expect(sentence('es', { exportKind: 'yearbook' })).toEqual({
      headline: 'El archivo anual de Harbour Trust está listo',
      body: 'Descárgalo una vez, desde los ajustes del espacio de trabajo.',
    });
  });

  test('says export for a data export, and for an older note that names no kind', () => {
    for (const payload of [{ exportKind: 'data' }, {}, { exportKind: 'something else' }]) {
      expect(sentence('en', payload).headline).toBe('The export of Harbour Trust is ready');
      expect(sentence('es', payload).headline).toBe('La exportación de Harbour Trust está lista');
    }
  });
});
