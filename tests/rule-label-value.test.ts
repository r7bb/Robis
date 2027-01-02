import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { namesNoLabel } from '@robis/web/features/automations/rule-editor.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

const LABELS = ['Bug', 'Needs design'];

describe('a label condition naming no label', () => {
  test('says so when the workspace has no label called that', () => {
    expect(namesNoLabel('bugg', LABELS)).toBe(true);
  });

  test('matches names the way rules do, without minding case or spaces', () => {
    expect(namesNoLabel('bug', LABELS)).toBe(false);
    expect(namesNoLabel('  NEEDS DESIGN ', LABELS)).toBe(false);
  });

  test('says nothing while the labels load or before a name is typed', () => {
    expect(namesNoLabel('bugg', null)).toBe(false);
    expect(namesNoLabel('   ', LABELS)).toBe(false);
  });

  test('with no labels at all, any name is unknown', () => {
    expect(namesNoLabel('Bug', [])).toBe(true);
  });
});

describe('the rule editor’s label field', () => {
  const source = readFileSync('frontend/features/automations/rule-fields.tsx', 'utf8');

  test('offers the workspace’s labels and ties the note to the field', () => {
    expect(source).toMatch(/list=\{`\$\{id\}-labels`\}/);
    expect(source).toMatch(/aria-describedby=\{unknown \? `\$\{id\}-none` : undefined\}/);
  });

  test('the note names the label in both languages', () => {
    expect(translate('en', 'ruleForm.noSuchLabel', { name: 'Bugg' })).toBe(
      'No label is called “Bugg” yet, so this matches nothing until one is.',
    );
    expect(translate('es', 'ruleForm.noSuchLabel', { name: 'Bugg' })).toContain('“Bugg”');
  });
});
