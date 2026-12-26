import { afterEach, describe, expect, test } from 'bun:test';
import { endsAt } from '@robis/web/features/sandbox/sandbox-model.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

const full = translate('en', 'sandbox.noteFull');
const short = translate('en', 'sandbox.noteShort');

afterEach(() => setFormatLocale('en', []));

describe('the sandbox banner’s words', () => {
  test('both say you are trying Robis, as the sandbox journey looks for', () => {
    expect(full.startsWith('You are trying Robis')).toBe(true);
    expect(short.startsWith('You are trying Robis')).toBe(true);
  });

  test('the phone’s is shorter, and both still say it is removed', () => {
    expect(short.length).toBeLessThan(full.length - 20);
    expect(full).toContain('removed');
    expect(short).toContain('removed');
  });

  test('in Spanish, the note and when it ends', () => {
    expect(translate('es', 'sandbox.noteFull')).toStartWith('Estás probando Robis');
    setFormatLocale('es', []);
    const now = new Date(2026, 11, 3, 10, 0);
    expect(endsAt(new Date(2026, 11, 3, 14, 5), now)).toBe('hoy a las 14:05');
    expect(endsAt(new Date(2026, 11, 4, 9, 30), now)).toBe('mañana a las 09:30');
    expect(endsAt(new Date(2026, 11, 3, 10, 10), now)).toBe('en unos minutos');
    expect(endsAt(new Date(2026, 11, 3, 9, 59), now)).toBe('ahora');
  });
});
