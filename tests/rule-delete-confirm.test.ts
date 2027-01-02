import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { translate } from '@robis/web/lib/i18n/translate.ts';

const view = readFileSync('frontend/features/automations/rules-view.tsx', 'utf8');

describe('deleting an automation rule', () => {
  test('asks first, in the dialog every other delete uses, naming the rule', () => {
    expect(view).toContain('<DeleteButton');
    expect(view).toContain('kind="rule"');
    expect(view).toContain('name={rule.name}');
  });

  test('no longer deletes on a single press', () => {
    expect(view).not.toContain('remove.mutate()');
    expect(view).toContain('await remove.mutateAsync()');
  });

  test('says what goes with it, and the gentler way, in both languages', () => {
    expect(
      translate('en', 'delete.label', {
        kind: translate('en', 'delete.kind.rule'),
        name: 'Triage bugs',
      }),
    ).toBe('Delete rule Triage bugs');
    expect(translate('en', 'rules.deleteCascade')).toContain('turn it off instead');
    expect(translate('es', 'delete.kind.rule')).toBe('regla');
    expect(translate('es', 'rules.deleteCascade')).toContain('apágala');
  });

  test('in a sandbox, which has no switch to turn it off, the gentler way is left unsaid', () => {
    expect(view).toContain(
      "cascade={t(sandbox ? 'rules.deleteCascadeSandbox' : 'rules.deleteCascade')}",
    );
    expect(translate('en', 'rules.deleteCascadeSandbox')).not.toContain('turn it off');
    expect(translate('es', 'rules.deleteCascadeSandbox')).not.toContain('apágala');
  });
});
