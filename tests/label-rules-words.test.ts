import { describe, expect, test } from 'bun:test';
import {
  labelCascade,
  labelRules,
  mergeSentence,
  renameRules,
} from '@robis/web/lib/label-title.ts';

/**
 * The Labels page says when automation rules name a label: beside it, while
 * renaming it (they follow), before deleting it (they stop matching) and
 * before merging it (they name the kept one). Nothing is said for none.
 */

describe('rules naming a label, on the Labels page', () => {
  test('are counted beside it, and nothing is said for none', () => {
    expect([0, 1, 2].map((n) => labelRules(n))).toEqual([
      null,
      'Named in 1 rule',
      'Named in 2 rules',
    ]);
    expect([1, 2].map((n) => labelRules(n, 'es'))).toEqual([
      'Nombrada en 1 regla',
      'Nombrada en 2 reglas',
    ]);
  });

  test('follow a rename, as the form says', () => {
    expect(renameRules(0)).toBeNull();
    expect(renameRules(1)).toBe('The rule naming it will follow a new name.');
    expect(renameRules(3, 'es')).toBe('Las 3 reglas que la nombran seguirán al nuevo nombre.');
  });

  test('stop matching once it is deleted, said after what comes off the issues', () => {
    expect(labelCascade(2, 'en', 1)).toBe(
      'It comes off the 2 issues that have it. 1 automation rule names it and will stop matching.',
    );
    expect(labelCascade(0, 'es', 2)).toBe(
      'Ninguna tarea la tiene, así que nada más cambia. 2 reglas de automatización la nombran y dejarán de cumplirse.',
    );
    expect(labelCascade(2)).toBe('It comes off the 2 issues that have it.');
  });

  test('name the kept label after a merge', () => {
    expect(mergeSentence('Bug', 'Defect', 0, 'en', 2)).toBe(
      'No issue has Bug, so it is simply deleted. The 2 rules naming Bug will name Defect.',
    );
    expect(mergeSentence('Bug', 'Defect', 1, 'es', 1)).toBe(
      'La única tarea con Bug pasa a tener Defect, y Bug se borra. La regla que nombra Bug pasará a nombrar Defect.',
    );
  });
});
