import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { missingLabels, namesNoLabel } from '@robis/web/features/automations/rule-editor.ts';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';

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

describe('a saved rule naming a label that is gone', () => {
  const cond = (value: string) => ({ field: 'label' as const, op: 'is' as const, value });
  const rule = {
    conditions: [cond('Bug'), cond('Old')],
    action: { kind: 'set_status' as const, status: 'done' as const },
    moreActions: [],
    branches: [{ conditions: [cond('gone too')], actions: [] }],
  };

  test('lists each name no label has, from the rule and its branches, in order', () => {
    expect(missingLabels(rule as never, ['bug'])).toEqual(['gone too', 'old']);
  });

  test('lists nothing when every name is a label, or while the labels load', () => {
    expect(missingLabels(rule as never, ['Bug', 'old', 'Gone Too'])).toEqual([]);
    expect(missingLabels(rule as never, null)).toEqual([]);
  });

  test('the rule’s note counts the names in both languages', () => {
    expect(translatePlural('en', 'rules.noSuchLabel', 1, { names: '“old”' })).toBe(
      'No label is called “old”, so this rule cannot match until one is.',
    );
    expect(translatePlural('en', 'rules.noSuchLabel', 2, { names: '“a”, “b”' })).toContain(
      'No labels are called “a”, “b”',
    );
    expect(translatePlural('es', 'rules.noSuchLabel', 2, { names: '“a”' })).toContain('“a”');
  });
});
