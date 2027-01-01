import { describe, expect, test } from 'bun:test';
import {
  cssString,
  printedForName,
} from '@robis/web/features/meetings/papers/printed-for-model.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * A printed pack names who it was printed for and when, on every sheet,
 * so a copy left on a train says whose it was.
 */
describe('who a printed pack is for', () => {
  test.each([
    [{ name: 'Ana Lopez', username: 'ana' }, 'Ana Lopez'],
    [{ name: '  Ana Lopez  ', username: 'ana' }, 'Ana Lopez'],
    [{ name: '', username: 'ana' }, '@ana'],
    [{ name: '   ', username: 'ana' }, '@ana'],
  ])('%o prints as %s', (user, expected) => {
    expect(printedForName(user)).toBe(expected);
  });

  test('says nobody while the reader is not known yet', () => {
    expect(printedForName(undefined)).toBeNull();
  });
});

describe('the line on each sheet', () => {
  test('in English and Spanish', () => {
    const values = { name: 'Ana Lopez', day: 'Fri, Jan 1' };
    expect(translate('en', 'meetingPack.printedFor', values)).toBe(
      'Printed for Ana Lopez on Fri, Jan 1. Please do not pass it on.',
    );
    expect(translate('es', 'meetingPack.printedFor', values)).toBe(
      'Impreso para Ana Lopez el Fri, Jan 1. Por favor, no lo compartas.',
    );
  });
});

describe('the line as a CSS string', () => {
  test.each([
    ['Printed for Ana Lopez', '"Printed for Ana Lopez"'],
    ['Printed for Ana "Nan" Lopez', '"Printed for Ana \\"Nan\\" Lopez"'],
    ['Printed for a\\b', '"Printed for a\\\\b"'],
    ['Printed for Ana\nLopez', '"Printed for Ana Lopez"'],
  ])('%s', (text, expected) => {
    expect(cssString(text)).toBe(expected);
  });
});
