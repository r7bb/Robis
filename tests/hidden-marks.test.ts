import { describe, expect, test } from 'bun:test';
import { withoutHiddenMarks } from '@robis/shared';

/**
 * Words people read as short names (a label, its description) lose the
 * marks nobody can see: ones that turn text around or take no space, which
 * can make a name look blank or read as something it is not.
 */
describe('hidden marks', () => {
  test('direction overrides and isolates are taken out', () => {
    expect(withoutHiddenMarks('Infra‮gnp.exe')).toBe('Infragnp.exe');
    expect(withoutHiddenMarks('⁦Bug⁩')).toBe('Bug');
    expect(withoutHiddenMarks('a‎b‏c')).toBe('abc');
  });

  test('marks that take no space are taken out', () => {
    expect(withoutHiddenMarks('​')).toBe('');
    expect(withoutHiddenMarks('﻿Bug⁠')).toBe('Bug');
  });

  test('joiners stay: emoji and scripts need them', () => {
    const family = '\u{1F468}‍\u{1F469}‍\u{1F467}';
    expect(withoutHiddenMarks(family)).toBe(family);
    const persian = 'می‌خواهم';
    expect(withoutHiddenMarks(persian)).toBe(persian);
  });

  test('ordinary text is left as it is', () => {
    expect(withoutHiddenMarks('Café, déjà vu, 日本語')).toBe('Café, déjà vu, 日本語');
  });
});
