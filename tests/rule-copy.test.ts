import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { START } from '@robis/web/features/automations/rule-draft.ts';
import {
  asCopy,
  editorFromDraft,
  RULE_NAME_MAX,
} from '@robis/web/features/automations/rule-editor.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

const view = readFileSync('frontend/features/automations/rules-view.tsx', 'utf8');

describe('copying a rule into a new one', () => {
  const editor = editorFromDraft({ ...START, name: 'Bugs go urgent' });

  test('keeps everything the rule does under the new name, leaving the rule as it was', () => {
    const copy = asCopy(editor, 'Bugs go urgent, copy');
    expect(copy).toEqual({ ...editor, name: 'Bugs go urgent, copy' });
    expect(editor.name).toBe('Bugs go urgent');
  });

  test('cuts a long name to what a rule may have', () => {
    const copy = asCopy(editor, `${'x'.repeat(RULE_NAME_MAX)}, copy`);
    expect(copy.name).toHaveLength(RULE_NAME_MAX);
  });

  test('is offered for any rule the form can show, in a sandbox too, and fills the new-rule form', () => {
    expect(view).toContain('const copyable = editorOf(rule);');
    expect(view).toContain('onClick={() => onCopy(copyable)}');
    expect(view).toMatch(/key=\{copy \? `copy-\$\{copy\.n\}` : carried/);
  });

  test('is named in words a screen reader hears beginning with the button’s own', () => {
    const en = translate('en', 'rules.copyLabel', { name: 'Bugs go urgent' });
    expect(en.startsWith(translate('en', 'rules.copy'))).toBe(true);
    const es = translate('es', 'rules.copyLabel', { name: 'Bugs go urgent' });
    expect(es.startsWith(translate('es', 'rules.copy'))).toBe(true);
    expect(translate('en', 'rules.newCopy', { name: 'Bugs go urgent' })).toBe(
      'A new rule, copied from “Bugs go urgent”',
    );
  });
});
