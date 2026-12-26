import { describe, expect, test } from 'bun:test';
import { textStats, wordCount } from '@robis/web/features/documents/text-stats.ts';

describe('counting a document’s words', () => {
  test('runs between spaces, any spacing, any script', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount('   \n  ')).toBe(0);
    expect(wordCount('one two\nthree\t four ')).toBe(4);
    expect(wordCount('Café déjà vu, naïve!')).toBe(4);
  });
});

describe('how long it is, said in words', () => {
  test('nothing yet, one word, and a short note read in under a minute', () => {
    expect(textStats('')).toBe('No words yet');
    expect(textStats('Hello')).toBe('1 word · under a minute to read');
    expect(textStats('a few words here')).toBe('4 words · under a minute to read');
  });

  test('longer ones in minutes, the count grouped by thousands', () => {
    expect(textStats('word '.repeat(230))).toBe('230 words · about 1 minute to read');
    expect(textStats('word '.repeat(1234))).toBe('1,234 words · about 5 minutes to read');
  });

  test('in Spanish', () => {
    expect(textStats('', 'es')).toBe('Todavía no hay palabras');
    expect(textStats('Hola', 'es')).toBe('1 palabra · menos de un minuto de lectura');
    expect(textStats('word '.repeat(230), 'es')).toBe(
      '230 palabras · alrededor de 1 minuto de lectura',
    );
    expect(textStats('word '.repeat(460), 'es')).toBe('460 palabras · unos 2 minutos de lectura');
  });
});
